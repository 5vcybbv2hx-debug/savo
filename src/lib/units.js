/**
 * units.js — eine Einheit für Getränke-Bestände.
 *
 * Lagereinheit ist immer die Einzelflasche (bei Fässern Liter).
 * Gebinde (Kasten 12×/20×/24×, Karton, Kiste) sind nur Verpackung und
 * werden ausschließlich beim Wareneingang in Flaschen umgerechnet:
 *   2 Kästen × 24 = 48 Flaschen
 */

export const DRINK_CATEGORIES = [
    'Getränke', 'Spirituosen', 'Bier', 'Softdrinks', 'Energy',
    'Wein', 'Wasser', 'Saft', 'Sirup', 'Heißgetränke',
];

export function packagingOptions(article) {
    return (article?.supplier_details || []).flatMap(s => s.packaging_options || []);
}

/** Standardgebinde des Artikels (is_default, sonst erste Option). */
export function defaultPackaging(article) {
    const options = packagingOptions(article);
    return options.find(o => o.is_default) || options[0] || null;
}

export function isKeg(article) {
    return String(defaultPackaging(article)?.packaging_type || '').toLowerCase() === 'fass';
}

export function isDrink(article) {
    return DRINK_CATEGORIES.includes(article?.category);
}

/** Liter je Fass — aus der Inhaltsangabe, sonst aus dem Gebindelabel, sonst 30 l. */
export function litersPerKeg(article) {
    const amount = Number(article?.content_amount);
    if (Number.isFinite(amount) && amount > 0 && /l/i.test(article?.content_unit || 'l')) return amount;
    const label = defaultPackaging(article)?.label || '';
    const match = /(\d+(?:[.,]\d+)?)\s*l/i.exec(label);
    return match ? Number(match[1].replace(',', '.')) : 30;
}

/** Wie viele Lagereinheiten (Flaschen bzw. Liter) stecken in einem Gebinde? */
export function unitsPerPackage(article) {
    if (isKeg(article)) return litersPerKeg(article);
    const perPack = Number(defaultPackaging(article)?.units_per_pack);
    return Number.isFinite(perPack) && perPack > 0 ? perPack : 1;
}

/**
 * Anzeige-Einheit des Bestands.
 * Getränke: Flaschen · Fässer: Liter · alles andere: bisherige Inhaltsangabe.
 */
export function stockUnit(article) {
    if (isKeg(article)) return 'Liter';
    if (isDrink(article)) return 'Flaschen';
    return article?.content_unit || 'Stück';
}

/** Zahl mit Einheit, z. B. "41 Flaschen". */
export function withStockUnit(article, qty) {
    const n = Number(qty);
    if (!Number.isFinite(n)) return '—';
    return `${n} ${stockUnit(article)}`;
}