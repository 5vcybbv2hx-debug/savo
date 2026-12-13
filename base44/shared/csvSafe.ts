/**
 * csvSafe.ts — Schutz gegen CSV-/Formel-Injection (CWE-1236).
 *
 * Freitext (Notizen, Lieferanten, Bezeichnungen) kann von Mitarbeitern
 * gesetzt werden. Beginnt eine Zelle mit = + - @ TAB oder CR, interpretiert
 * Excel/LibreOffice sie als Formel. Ein führendes Hochkomma neutralisiert das.
 */
export function sanitizeCsvCell(value: unknown): string {
    const s = value == null ? '' : String(value);
    return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** Zelle neutralisieren und in Anführungszeichen setzen. */
export function csvCell(value: unknown): string {
    return `"${sanitizeCsvCell(value).replace(/"/g, '""')}"`;
}