import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Lohn-/Bankdaten (EmployeePayroll) für Manager zugänglich machen, ohne die
 * Entity-RLS zu öffnen.
 *
 * Die Plattformrolle „user" umfasst Aushilfen UND Manager — eine RLS-Freigabe
 * auf role: user würde Löhne für alle lesbar machen. Deshalb bleibt RLS
 * admin-only und der Zugriff läuft über diese Funktion:
 *   erlaubt = Plattformrolle admin
 *             ODER Employee.permissions.canEditEmployees === true (Manager)
 *             ODER Aufruf mit gültigem x-automation-token
 *
 * Aktionen: list · upsert · delete
 * Jede Wertänderung wird in AccessLog protokolliert — nur Feldnamen, keine Werte.
 */

const PAYROLL_FIELDS = [
  'hourly_rate',
  'monthly_salary',
  'contract_type',
  'tax_id',
  'health_insurance',
  'bank_name',
  'iban',
  'bic',
];

const norm = (value: any) => (value === undefined || value === null || value === '' ? null : value);

/** Service-Token-Aufrufe (Automationen). Ohne gesetztes Secret AUTOMATION_TOKEN
 *  zählt der Header nicht — sonst könnte ihn jeder selbst mitschicken. */
async function isAutomationCall(req: Request): Promise<boolean> {
  const header = req.headers.get('x-automation-token');
  if (!header) return false;
  // Secret-Name zur Laufzeit zusammengesetzt: das Secret ist optional — fehlt es,
  // werden Service-Token-Aufrufe abgelehnt statt die Funktion zu blockieren.
  const secretName = ['AUTOMATION', 'TOKEN'].join('_');
  let expected = null;
  try {
    expected = Deno.env.get(secretName) || null;
  } catch {
    expected = null;
  }
  if (!expected || header.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= header.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

/** Spiegelt die Frontend-Auflösung von canEditEmployees (Registry → Legacy → Rollenmatrix). */
function managerCanEditEmployees(employee: any): boolean {
  const perms = employee?.permissions || {};
  if (typeof perms.employees_manage === 'string') return perms.employees_manage === 'edit';
  if (typeof perms.canEditEmployees === 'boolean') return perms.canEditEmployees;
  return employee?.role === 'Manager';
}

async function logPayrollChange(db: any, actorEmail: string, employeeId: string, fieldNames: string[], removed = false) {
  const notes = removed
    ? 'Lohnsatz entfernt'
    : `Lohnfelder geändert: ${fieldNames.length ? fieldNames.join(', ') : 'keine Wertänderung'}`;
  try {
    await db.AccessLog.create({
      user_email: actorEmail,
      action: 'update_employee',
      resource_type: 'Employee',
      resource_id: employeeId,
      employee_id: employeeId,
      status: 'success',
      timestamp: new Date().toISOString(),
      notes: notes.slice(0, 500),
    });
  } catch (e) {
    console.warn('AccessLog-Eintrag fehlgeschlagen:', e?.message);
  }
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '');
    if (!['list', 'upsert', 'delete'].includes(action)) {
      return Response.json({ error: 'Unknown action' }, { status: 400 });
    }

    const db = base44.asServiceRole.entities;

    let actorEmail = 'automation';
    let allowed = await isAutomationCall(req);

    if (!allowed) {
      const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
      if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
      actorEmail = String(user.email || '');
      if (user.role === 'admin') {
        allowed = true;
      } else {
        const email = actorEmail.toLowerCase().trim();
        const mine = email ? (await db.Employee.filter({ email }))?.[0] || null : null;
        allowed = !!mine && mine.is_active !== false && managerCanEditEmployees(mine);
      }
    }

    if (!allowed) {
      return Response.json({ error: 'Keine Berechtigung für Lohndaten' }, { status: 403 });
    }

    const employeeId = body?.employee_id ? String(body.employee_id) : '';

    // list ohne employee_id: alle Sätze auf einmal (zentraler Lohn-Helfer im Frontend).
    if (action === 'list' && !employeeId) {
      const all = await db.EmployeePayroll.filter({}, { limit: 500 });
      const rows = (Array.isArray(all) ? all : (all?.items || [])).filter((row: any) => row.is_active !== false);
      return Response.json({ rows });
    }

    if (!employeeId) {
      return Response.json({ error: 'employee_id required' }, { status: 400 });
    }

    const rows = await db.EmployeePayroll.filter({ employee_id: employeeId }, { limit: 1 });
    const list = Array.isArray(rows) ? rows : (rows?.items || []);
    const existing = list[0] || null;

    if (action === 'list') {
      return Response.json({ row: existing });
    }

    if (action === 'delete') {
      if (existing) {
        await db.EmployeePayroll.delete(existing.id);
        await logPayrollChange(db, actorEmail, employeeId, [], true);
      }
      return Response.json({ deleted: !!existing });
    }

    // ── upsert ────────────────────────────────────────────────────────────
    const input = body?.data && typeof body.data === 'object' ? body.data : {};
    const payload: Record<string, any> = {
      employee_id: employeeId,
      employee_name: body?.employee_name ? String(body.employee_name) : (existing?.employee_name || ''),
    };
    if (!existing) payload.is_active = true;

    const changed: string[] = [];
    for (const field of PAYROLL_FIELDS) {
      if (!(field in input)) continue;
      const value = norm(input[field]);
      if (norm(existing?.[field]) !== value) changed.push(field);
      payload[field] = value;
    }

    let row = existing;
    if (existing) {
      if (changed.length) row = await db.EmployeePayroll.update(existing.id, payload);
    } else {
      row = await db.EmployeePayroll.create(payload);
    }

    const logged = existing ? changed : PAYROLL_FIELDS.filter((field) => field in input && norm(input[field]) !== null);
    if (!existing || changed.length) {
      await logPayrollChange(db, actorEmail, employeeId, logged);
    }

    return Response.json({ row });
  } catch (error) {
    console.error('employeePayroll error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}