/**
 * deliveryNoteUnits.js — Einheiten-Mapping für Lieferscheine.
 * Kasten/Dose/Flasche/Fass werden auf die Lagereinheit umgerechnet,
 * das Fass bleibt als Anzahl Fässer (Inhalt in Litern ist nur Information).
 */

export const UNIT_CODES = ['Ka', 'Fa', 'Do', 'Fl', 'Ba', 'St', 'kg'];

export const UNIT_LABELS = {
  Ka: 'Kasten',
  Fa: 'Fass',
  Do: 'Dose',
  Fl: 'Flasche',
  Ba: 'Bag in Box',
  St: 'Stück',
  kg: 'kg',
};

/** Lagereinheit, in der gebucht wird. */
export const UNIT_TARGETS = {
  Ka: 'Flaschen',
  Fa: 'Fässer',
  Do: 'Dosen',
  Fl: 'Flaschen',
  Ba: 'Beutel',
  St: 'Stück',
  kg: 'kg',
};

export function unitLabel(code) {
  return UNIT_LABELS[code] || UNIT_LABELS.St;
}

/** Alte Freitext-Einheit ("Karton", "Flaschen", …) auf ein Kürzel abbilden. */
export function unitCodeFromLegacy(unit) {
  const u = String(unit || '').trim().toLowerCase();
  if (!u) return 'St';
  if (u.startsWith('kasten') || u.startsWith('karton') || u.startsWith('kiste') || u === 'ka') return 'Ka';
  if (u.startsWith('fass') || u === 'fa') return 'Fa';
  if (u.startsWith('dose') || u === 'do') return 'Do';
  if (u.startsWith('flasch') || u === 'fl') return 'Fl';
  if (u.startsWith('bag') || u === 'ba') return 'Ba';
  if (u === 'kg' || u.startsWith('kilo')) return 'kg';
  return 'St';
}

export function packageCount(position) {
  const value = position?.quantity_packages ?? position?.quantity;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function perPackaging(position) {
  const value = position?.units_per_packaging ?? position?.unit_size;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * Gebuchte Menge = Menge genau so, wie sie auf dem Lieferschein steht.
 * Keine Multiplikation mit der Gebindegröße (Spalte "Geb." ist nur Information),
 * keine Umrechnung in Stück. "24 Dosen" bleibt 24.
 */
export function quantityUnits(position) {
  return packageCount(position);
}

const fmt = (n) => String(Math.round(Number(n) * 1000) / 1000).replace('.', ',');

/**
 * Anzeige der Belegmenge: "24 Dose (Geb. 24)" bzw. "2 Fass (30,00 l)".
 * Bewusst ohne Umrechnung — gebucht wird genau diese Menge.
 */
export function unitBreakdown(position) {
  const packages = packageCount(position);
  const code = position?.unit_code || unitCodeFromLegacy(position?.unit);
  const per = perPackaging(position);
  const content = position?.content_amount
    ? `${fmt(position.content_amount)} ${position.content_unit || ''}`.trim()
    : null;

  if (packages === null) return { code, text: '', units: null };

  const label = unitLabel(code);
  const gebinde = per > 1 ? ` (Geb. ${fmt(per)})` : '';
  const text = `${fmt(packages)} ${label}${gebinde}${content ? ` · ${content}` : ''}`;
  return { code, text, units: packages };
}