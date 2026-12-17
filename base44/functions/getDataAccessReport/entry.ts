import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Sammelt die Daten für die Auskunft nach Art. 15 DSGVO.
 *
 * - Ohne employee_id: eigene Daten (Zuordnung über die E-Mail des Kontos).
 * - Mit employee_id: nur Admins, für beliebige Mitarbeiter.
 *
 * Die Abfrage läuft über die Service-Rolle, weil mehrere Quellen
 * (Urlaubsanträge, Einwilligungen) sonst nicht lesbar wären. Es werden nur
 * Daten der angefragten Person zurückgegeben — und nie Dateipfade von
 * Dokumenten, nur deren Metadaten.
 */
const LIMIT = 500;

const EMPLOYEE_FIELDS = [
  ['employee_number', 'Personalnummer'],
  ['name', 'Name'],
  ['short_name', 'Kurzname'],
  ['role', 'Position'],
  ['contract_type', 'Vertragsart'],
  ['entry_date', 'Eintrittsdatum'],
  ['weekly_hours', 'Wochenstunden'],
  ['birthday', 'Geburtsdatum'],
  ['birth_name', 'Geburtsname'],
  ['birth_place', 'Geburtsort'],
  ['nationality', 'Nationalität'],
  ['street', 'Straße'],
  ['postal_code', 'PLZ'],
  ['city', 'Ort'],
  ['email', 'E-Mail'],
  ['phone', 'Telefon'],
  ['activity', 'Tätigkeit'],
  ['education', 'Ausbildung'],
  ['tshirt_size', 'T-Shirt-Größe'],
  ['pullover_size', 'Pullover-Größe'],
  ['hourly_rate', 'Stundensatz'],
  ['monthly_salary', 'Monatsgehalt'],
  ['vacation_days_per_year', 'Urlaubstage pro Jahr'],
  ['bank_name', 'Bank'],
  ['iban', 'IBAN'],
  ['bic', 'BIC'],
  ['tax_id', 'Steuer-ID'],
  ['pension_number', 'Rentenversicherungsnummer'],
  ['health_insurance', 'Krankenkasse'],
  ['emergency_contact_name', 'Notfallkontakt'],
  ['emergency_contact_phone', 'Notfallkontakt Telefon'],
  ['emergency_contact_relation', 'Notfallkontakt Beziehung'],
];

const employeeData = (employee) => {
  if (!employee) return [];
  return EMPLOYEE_FIELDS
    .filter(([key]) => employee[key] !== undefined && employee[key] !== null && employee[key] !== '')
    .map(([key, label]) => ({ label, value: employee[key] }));
};

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const requestedId = body?.employee_id ? String(body.employee_id) : null;
    const isAdmin = user.role === 'admin';

    if (requestedId && !isAdmin) {
      return Response.json({ error: 'Forbidden: Admin required' }, { status: 403 });
    }

    const db = base44.asServiceRole.entities;

    const userEmail = String(user.email || '');
    const employee = requestedId
      ? await db.Employee.get(requestedId).catch((e) => (e.status === 404 ? null : Promise.reject(e)))
      : (userEmail ? (await db.Employee.filter({ email: userEmail }))?.[0] || null : null);

    if (requestedId && !employee) {
      return Response.json({ error: 'Employee not found' }, { status: 404 });
    }

    const email = String(employee?.email || userEmail || '');
    const employeeId = employee?.id || null;

    const [timeEntries, shifts, vacations, consents, documents, companyRecords] = await Promise.all([
      employeeId
        ? db.TimeEntry.filter({ employee_id: employeeId }, { sort: '-date', limit: LIMIT })
        : Promise.resolve({ items: [] }),
      employeeId
        ? db.Shift.filter({ employee_id: employeeId }, { sort: '-date', limit: LIMIT })
        : Promise.resolve({ items: [] }),
      employeeId
        ? db.VacationRequest.filter({ employee_id: employeeId }, { sort: '-created_date', limit: LIMIT })
        : Promise.resolve({ items: [] }),
      email
        ? db.UserConsent.filter({ user_email: email }, { sort: '-created_date', limit: LIMIT })
        : Promise.resolve({ items: [] }),
      employeeId
        ? db.EmployeeDocument.filter({ employee_id: employeeId }, { sort: '-created_date', limit: LIMIT })
        : Promise.resolve({ items: [] }),
      db.CompanyInfo.filter({ created_date: { $gte: '2000-01-01T00:00:00.000Z' } }, { limit: 1 }),
    ]);

    const company = (companyRecords?.items || companyRecords || [])[0] || null;

    return Response.json({
      generated_at: new Date().toISOString(),
      subject: {
        name: employee?.name || user.full_name || '',
        email,
        employee_number: employee?.employee_number || '',
        account_created: user.created_date || null,
        role: employee?.role || '',
        scope: requestedId ? 'employee' : 'self',
      },
      employee: employeeData(employee),
      time_entries: (timeEntries?.items || []).map((e) => ({
        date: e.date,
        start_time: e.start_time,
        end_time: e.end_time,
        break_minutes: e.break_minutes || 0,
        total_hours: e.total_hours ?? null,
        status: e.status || '',
        notes: e.notes || '',
      })),
      shifts: (shifts?.items || []).map((s) => ({
        date: s.date,
        start_time: s.start_time,
        end_time: s.end_time,
        shift_type: s.shift_type || '',
        status: s.status || 'geplant',
      })),
      vacations: (vacations?.items || []).map((v) => ({
        start_date: v.start_date || '',
        end_date: v.end_date || '',
        days: v.days_count ?? null,
        type: v.type || '',
        status: v.status || '',
        notes: v.notes || '',
      })),
      consents: (consents?.items || []).map((c) => ({
        type: [c.privacy_accepted ? 'Datenschutzerklärung' : null, c.imprint_accepted ? 'Impressum' : null]
          .filter(Boolean)
          .join(', ') || 'Zustimmung',
        version: [c.privacy_policy_version, c.imprint_version].filter(Boolean).join(' / '),
        date: c.accepted_date || c.created_date || '',
      })),
      documents: (documents?.items || []).map((d) => ({
        name: d.file_name,
        type: d.document_type,
        uploaded_by: d.uploaded_by || '',
        created_date: d.created_date,
      })),
      company: company
        ? {
            company_name: company.company_name || '',
            street: company.street || '',
            postal_code: company.postal_code || '',
            city: company.city || '',
            email: company.email || '',
            phone: company.phone || '',
          }
        : null,
    });
  } catch (error) {
    console.error('getDataAccessReport error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}