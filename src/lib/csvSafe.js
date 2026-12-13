/**
 * Schutz gegen CSV-/Formel-Injection (CWE-1236).
 * Beginnt eine Zelle mit = + - @ TAB oder CR, interpretiert Excel/LibreOffice
 * sie als Formel — ein führendes Hochkomma neutralisiert das.
 */
export function sanitizeCsvCell(value) {
    const s = value == null ? '' : String(value);
    return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}