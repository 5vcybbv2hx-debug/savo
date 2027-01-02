/**
 * Eine Zuordnung Login-Konto → Mitarbeiterdatensatz für den ganzen Server.
 *
 * Reihenfolge: erst die verknüpfte user_id, dann die Login-Adresse
 * (getrimmt, ohne Groß-/Kleinschreibung). Ein Treffer über die Adresse wird
 * einmalig als user_id nachgeschrieben, damit die Verknüpfung danach stabil ist.
 *
 * Das E-Mail-Feld des Mitarbeiters ist feldweise nur für Ersteller und Manager
 * lesbar — deshalb läuft der Abgleich immer mit Service-Role.
 */
export type EmployeeLinkResult = {
  employee: any | null;
  linkState: 'user_id' | 'email' | null;
  persisted: boolean;
};

export async function resolveEmployeeForUser(base44: any, user: any): Promise<EmployeeLinkResult> {
  const userId = user?.id;
  const email = (user?.email || '').toLowerCase().trim();
  if (!userId) return { employee: null, linkState: null, persisted: false };

  // a) dauerhafte Verknüpfung
  const linked = await base44.asServiceRole.entities.Employee.filter({ user_id: userId });
  const linkedHit = (linked || []).find((e: any) => e.is_active !== false);
  if (linkedHit) return { employee: linkedHit, linkState: 'user_id', persisted: true };

  // b) Login-Adresse
  if (!email) return { employee: null, linkState: null, persisted: false };

  const byEmail = await base44.asServiceRole.entities.Employee.filter({ email, is_active: true });
  let employee = (byEmail || [])[0] || null;

  if (!employee) {
    const all = await base44.asServiceRole.entities.Employee.filter({ is_active: true }, '-created_date', 500);
    employee = (all || []).find((e: any) => (e.email || '').toLowerCase().trim() === email) || null;
  }

  // c) nichts gefunden
  if (!employee) return { employee: null, linkState: null, persisted: false };

  // Selbstheilung: Verknüpfung dauerhaft nachtragen
  try {
    await base44.asServiceRole.entities.Employee.update(employee.id, { user_id: userId });
    return { employee: { ...employee, user_id: userId }, linkState: 'email', persisted: true };
  } catch {
    // Zuordnung gilt für diese Sitzung, ist aber noch nicht dauerhaft gespeichert.
    return { employee, linkState: 'email', persisted: false };
  }
}