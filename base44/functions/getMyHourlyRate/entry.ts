import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Liefert den eigenen Stundensatz des angemeldeten Mitarbeiters.
 *
 * Der Stundensatz ist feldweise nur für Ersteller und Admins lesbar. Damit die
 * Verdienst-Anzeige beim Ausstempeln auch für normale Mitarbeiter stimmt, holt
 * diese Funktion ausschließlich den EIGENEN Satz — nie den anderer Personen.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const email = (user.email || '').toLowerCase().trim();
    if (!email) return Response.json({ hourly_rate: null });

    const employees = await base44.asServiceRole.entities.Employee.filter({ email, is_active: true });
    let employee = employees[0];

    if (!employee) {
      const all = await base44.asServiceRole.entities.Employee.filter({ is_active: true }, '-created_date', 500);
      employee = all.find((e) => (e.email || '').toLowerCase().trim() === email);
    }

    // Lohnsatz aus EmployeePayroll, Employee.hourly_rate nur noch als Fallback.
    let rate = null;
    if (employee?.id) {
      const rows = await base44.asServiceRole.entities.EmployeePayroll.filter({ employee_id: employee.id }, { limit: 1 });
      const row = (Array.isArray(rows) ? rows : (rows?.items || []))[0] || null;
      if (typeof row?.hourly_rate === 'number' && row.hourly_rate > 0) rate = row.hourly_rate;
    }
    if (rate == null) rate = employee?.hourly_rate ?? null;
    return Response.json({ hourly_rate: typeof rate === 'number' ? rate : null });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}