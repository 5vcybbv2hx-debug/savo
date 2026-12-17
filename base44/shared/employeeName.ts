/**
 * employee_name in TimeEntry/ClockEntry wird serverseitig aus dem verknüpften
 * Mitarbeiterdatensatz übernommen — nie aus einer Kopie des Stammsatzes.
 * Immer getrimmt, damit Schreibweisen nicht auseinanderlaufen.
 */
export const employeeNameOf = (employee?: { name?: string } | null): string =>
  String(employee?.name ?? '').trim();