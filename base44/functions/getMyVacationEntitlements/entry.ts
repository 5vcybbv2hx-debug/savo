import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { resolveEmployeeForUser } from '../../shared/employeeLink.ts';

/**
 * Eigene Urlaubsansprüche (VacationEntitlement) des angemeldeten Nutzers.
 *
 * Die Ansprüche sind nur für Manager lesbar. Für das eigene Urlaubskonto
 * braucht jede Person ihren Anspruch und Übertrag — deshalb serverseitig,
 * aber ausschließlich für den EIGENEN Mitarbeiterdatensatz.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { employee } = await resolveEmployeeForUser(base44, user);
    if (!employee) return Response.json({ entitlements: [] });

    const rows = await base44.asServiceRole.entities.VacationEntitlement.filter(
      { employee_id: employee.id },
      '-created_date',
      100,
    );

    return Response.json({ entitlements: rows || [] });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}