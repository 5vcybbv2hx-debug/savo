/**
 * employmentType.js — Trennung Aushilfen / Festangestellte.
 *
 * Ausschließlich über die Beschäftigungsart (Employee.contract_type),
 * nie über die App-Rolle (role). Manager- und Minijob-Rechte sagen nichts
 * über die Beschäftigungsart aus.
 *
 * Festangestellt = contract_type „Vollzeit" (z. B. Pierre Hugendubel, Marco Monachino).
 * Alle anderen — auch Manager und Minijobber — sind Aushilfen und fließen in die
 * Tageskalkulation ein.
 */

export const FULL_TIME_CONTRACT = 'Vollzeit';

export const isFullTimeContract = (employee) =>
    (employee?.contract_type || '').trim() === FULL_TIME_CONTRACT;

// Unbekannte Mitarbeiter (kein Datensatz) werden wie bisher nicht als Aushilfe gezählt.
export const isDailyPaid = (employee) => !!employee && !isFullTimeContract(employee);