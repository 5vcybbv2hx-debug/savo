/**
 * employeeName.js
 * employee_name in TimeEntry/ClockEntry kommt ausschließlich aus dem verknüpften
 * Mitarbeiterdatensatz — nie aus Formular, Freitext oder einem Auswahllabel.
 * Getrimmt, damit "Tanja Lange " und "Tanja Lange" nicht als zwei Personen laufen.
 */

export const cleanEmployeeName = (value) => String(value ?? '').trim();

export const employeeNameOf = (employee) => cleanEmployeeName(employee?.name);

/** Setzt employee_name aus dem Mitarbeiter; ohne Mitarbeiter bleibt der Payload unverändert. */
export function withEmployeeName(payload, employee) {
    const name = employeeNameOf(employee);
    if (!name || payload?.employee_name === name) return payload;
    return { ...payload, employee_name: name };
}