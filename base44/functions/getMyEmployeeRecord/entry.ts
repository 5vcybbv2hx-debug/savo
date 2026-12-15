import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Liefert den vollständigen eigenen Mitarbeitereintrag des angemeldeten Nutzers.
 *
 * Felder wie E-Mail, Telefon, Geburtstag, Adresse oder IBAN sind feldweise nur
 * für Ersteller und Admins lesbar. Mitarbeiter bekommen deshalb nur über diese
 * Funktion ihre EIGENEN Daten — niemals die anderer Personen.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const email = (user.email || '').toLowerCase().trim();
    if (!email) return Response.json({ employee: null });

    const employees = await base44.asServiceRole.entities.Employee.filter({ email, is_active: true });
    let employee = employees[0] || null;

    if (!employee) {
      const all = await base44.asServiceRole.entities.Employee.filter({ is_active: true }, '-created_date', 500);
      employee = all.find((e) => (e.email || '').toLowerCase().trim() === email) || null;
    }

    return Response.json({ employee });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}