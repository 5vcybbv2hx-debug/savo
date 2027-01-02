import { base44 } from '@/api/base44Client';

/**
 * Zentrale Zuordnung Login-Konto → Mitarbeiterdatensatz.
 *
 * Reihenfolge (serverseitig in getMyEmployeeRecord / shared/employeeLink.ts):
 * a) verknüpfte user_id
 * b) Login-Adresse (case-insensitive) — der Treffer wird einmalig als user_id
 *    nachgeschrieben, damit die Verknüpfung danach stabil ist
 * c) sonst null
 *
 * Der Abgleich läuft über die Backend-Function, weil das E-Mail-Feld des
 * Mitarbeiters feldweise nur für Ersteller und Manager lesbar ist und
 * geschützte Angaben (Kalender-Token, Stundensatz) nur so ankommen.
 *
 * Rückgabe: { employee, linkState, persisted }.
 * persisted === false heißt: Zuordnung gilt für die Sitzung, ist aber noch
 * nicht dauerhaft gespeichert.
 */
export const EMPLOYEE_LINK_MISSING = 'Kein Mitarbeiterkonto verknüpft — bitte bei Pierre melden.';

export async function resolveEmployee(user) {
  if (!user?.id) return { employee: null, linkState: null, persisted: false };

  const res = await base44.functions.invoke('getMyEmployeeRecord', {});
  const employee = res?.data?.employee ?? null;
  if (!employee) return { employee: null, linkState: null, persisted: false };

  return {
    employee,
    linkState: res.data.link_state ?? 'email',
    persisted: res.data.link_persisted !== false,
  };
}