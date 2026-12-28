/**
 * deliveryNoteUnits.js — Einheiten-Mapping für Lieferscheine.
 * Lagereinheit ist immer die Einzelflasche (Fass: Liter).
 * Der Lieferschein zählt Gebinde, der Bestand zählt Flaschen:
 *   2 Kästen × 24 = 48 Flaschen  →  stockUnits()
 * Preise bleiben pro Gebinde — dafür gilt weiter quantityUnits().
 */
import { litersPerKeg, unitsPerPackage, stockUnit } from '@/lib/units';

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
 * Lagereinheiten (Flaschen bzw. Liter), die diese Position dem Bestand zugibt.
 *   Kasten/Karton/Kiste × units_per_pack  ·  Fass × Liter je Fass  ·  sonst 1:1
 * Ohne Gebindeangabe auf dem Beleg gilt das Standardgebinde des Artikels.
 */
export function stockUnits(position, article = null) {
  const packages = packageCount(position);
  if (packages === null) return null;

  const code = position?.unit_code || unitCodeFromLegacy(position?.unit);
  const unitText = `${position?.unit || ''} ${position?.packaging || ''}`;

  if (code === 'Fa' || /fass/i.test(unitText)) {
    const liters = Number(position?.content_amount);
    const per = Number.isFinite(liters) && liters > 0 ? liters : (article ? litersPerKeg(article) : 30);
    return packages * per;
  }

  if (code === 'Ka' || /karton|kiste|pack/i.test(unitText)) {
    const per = perPackaging(position);
    const factor = per > 1 ? per : (article ? unitsPerPackage(article) : 1);
    return packages * factor;
  }

  return packages;
}

/**
 * Anzeige der Belegmenge: "2 Kasten (Geb. 24) · +48 Flaschen".
 * Gebindemenge bleibt sichtbar, die Zugangsmenge steht in Lagereinheiten dahinter.
 */
export function unitBreakdown(position, article = null) {
  const packages = packageCount(position);
  const code = position?.unit_code || unitCodeFromLegacy(position?.unit);
  const per = perPackaging(position);
  const content = position?.content_amount
    ? `${fmt(position.content_amount)} ${position.content_unit || ''}`.trim()
    : null;

  if (packages === null) return { code, text: '', units: null, stock_units: null };

  const stock = stockUnits(position, article);
  const label = unitLabel(code);
  const gebinde = per > 1 ? ` (Geb. ${fmt(per)})` : '';
  const stockHint = stock !== null && stock !== packages
    ? ` · +${fmt(stock)} ${article ? stockUnit(article) : (code === 'Fa' ? 'Liter' : 'Flaschen')}`
    : '';
  const text = `${fmt(packages)} ${label}${gebinde}${content ? ` · ${content}` : ''}${stockHint}`;
  return { code, text, units: packages, stock_units: stock };
}