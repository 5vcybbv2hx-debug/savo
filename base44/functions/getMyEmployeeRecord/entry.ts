import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { resolveEmployeeForUser } from '../../shared/employeeLink.ts';

/**
 * Liefert den vollständigen eigenen Mitarbeitereintrag des angemeldeten Nutzers.
 *
 * Felder wie E-Mail, Telefon, Geburtstag, Adresse oder IBAN sind feldweise nur
 * für Ersteller und Admins lesbar. Mitarbeiter bekommen deshalb nur über diese
 * Funktion ihre EIGENEN Daten — niemals die anderer Personen.
 *
 * Die Zuordnung selbst läuft über den gemeinsamen Helfer: erst die verknüpfte
 * user_id, dann die Login-Adresse (wird dabei dauerhaft nachgetragen).
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { employee, linkState, persisted } = await resolveEmployeeForUser(base44, user);

    // Eigene Urlaubsansprüche mitliefern: das Feld ist nur für Manager lesbar,
    // wird aber für das eigene Urlaubskonto gebraucht (nur der eigene Datensatz).
    const entitlements = employee
      ? (await base44.asServiceRole.entities.VacationEntitlement.filter(
          { employee_id: employee.id },
          '-created_date',
          100,
        )) || []
      : [];

    return Response.json({
      employee,
      link_state: linkState,
      link_persisted: persisted,
      vacation_entitlements: entitlements,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}