import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { resolveEmployeeForUser } from '../../shared/employeeLink.ts';

/**
 * Verknüpft einen Mitarbeiterdatensatz dauerhaft mit einem Login-Konto.
 *
 * Nur für Manager/Admin. Der Manager trägt die Login-Adresse ein; aufgelöst
 * wird sie serverseitig, weil die App-Nutzerliste für Nicht-Admins gesperrt ist.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Nicht angemeldet' }, { status: 401 });

    const { employee: me } = await resolveEmployeeForUser(base44, user);
    const isManager = user.role === 'admin' || me?.role === 'Manager';
    if (!isManager) {
      return Response.json({ error: 'Nur Manager dürfen Konten verknüpfen' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const employeeId = body.employee_id;
    const email = (body.email || '').toLowerCase().trim();
    if (!employeeId || !email) {
      return Response.json({ error: 'employee_id und Login-Adresse sind nötig' }, { status: 400 });
    }

    const employee = await base44.asServiceRole.entities.Employee.get(employeeId).catch(() => null);
    if (!employee) return Response.json({ error: 'Mitarbeiter nicht gefunden' }, { status: 404 });

    let target = null;
    try {
      const byEmail = await base44.asServiceRole.entities.User.filter({ email });
      target = (Array.isArray(byEmail) ? byEmail : byEmail?.items || [])[0] || null;
    } catch { /* Fallback unten */ }

    if (!target) {
      const all = await base44.asServiceRole.entities.User.list();
      const list = Array.isArray(all) ? all : all?.items || [];
      target = list.find((u) => (u.email || '').toLowerCase().trim() === email) || null;
    }

    if (!target) {
      return Response.json({ error: 'Kein App-Konto mit dieser Adresse' }, { status: 404 });
    }

    await base44.asServiceRole.entities.Employee.update(employeeId, { user_id: target.id });
    return Response.json({ ok: true, user_id: target.id, email: target.email });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}