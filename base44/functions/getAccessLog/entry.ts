import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Liefert das Zugriffsprotokoll (AccessLog) für die Recht-Seite.
 * Zugriff: Admin oder Manager (Employee.role Manager) — die RLS der Entity
 * bleibt bewusst admin-only, die Prüfung passiert hier serverseitig.
 */
const MAX_LIMIT = 100;

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const db = base44.asServiceRole.entities;
    const email = String(user.email || '');
    const me = email ? (await db.Employee.filter({ email }))?.[0] || null : null;
    const isManager = user.role === 'admin' || me?.role === 'Manager';
    if (!isManager) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const action = body?.action ? String(body.action) : null;
    const requested = Number(body?.limit) || MAX_LIMIT;
    const limit = Math.min(Math.max(requested, 1), MAX_LIMIT);

    const query = action ? { action } : { created_date: { $gte: '2000-01-01T00:00:00.000Z' } };
    const page = await db.AccessLog.filter(query, { sort: '-timestamp', limit });

    const items = (page?.items || []).map((entry) => ({
      id: entry.id,
      user_email: entry.user_email,
      action: entry.action,
      resource_type: entry.resource_type,
      resource_id: entry.resource_id || null,
      employee_id: entry.employee_id || null,
      status: entry.status || 'success',
      ip_address: entry.ip_address || null,
      notes: entry.notes || null,
      timestamp: entry.timestamp || entry.created_date,
    }));

    // Mitarbeiternamen für die Anzeige nachladen
    const employeeIds = [...new Set(items.map((i) => i.employee_id).filter(Boolean))];
    const employees = employeeIds.length
      ? await db.Employee.filter({ id: { $in: employeeIds } })
      : [];
    const names = {};
    for (const employee of employees || []) names[employee.id] = employee.name;

    return Response.json({ items, employee_names: names });
  } catch (error) {
    console.error('getAccessLog error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}