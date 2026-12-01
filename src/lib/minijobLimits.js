/**
 * Minijob-Grenzen (Geringfügigkeitsgrenze).
 *
 * Die Geringfügigkeitsgrenze ist gesetzlich definiert als 130 × Mindestlohn / 3.
 * Sie steigt damit automatisch mit dem Mindestlohn — 2026 bei 13,90 € Mindestlohn
 * ergibt 130 × 13,90 / 3 = 602,33 €, gerundet 603 €. 2027 bei 14,60 € → 633 €.
 */
export const MINIJOB_LIMITS = { 2024: 538, 2025: 556, 2026: 603, 2027: 633 };

/** Monatsgrenze des Jahres; ohne Eintrag gilt der aktuelle Wert 603 €. */
export function minijobLimit(year) {
    return MINIJOB_LIMITS[Number(year)] ?? 603;
}

/** Unvorhersehbare Überschreitungen sind in bis zu 2 Monaten im Jahr unschädlich. */
export const MINIJOB_TOLERANT_MONTHS = 2;

/** Jahresgrenze = Monatsgrenze × 12 (2026: 12 × 603 = 7.236 €). */
export const MINIJOB_ANNUAL_FACTOR = 12;