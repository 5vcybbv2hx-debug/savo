/**
 * CSV-Export für Schwund & Verluste.
 * Semikolon als Trenner, UTF-8 (BOM setzt der Aufrufer), Zahlen mit Komma,
 * Datum TT.MM.JJJJ, eine Kopfzeile, sortiert nach Datum aufsteigend.
 */
const HEADER = [
    'Datum', 'Artikel', 'Artikelnummer', 'Menge', 'Einheit',
    'Art', 'Wert_EUR', 'Notiz', 'Erfasst_von', 'Vorlage',
];

const escapeCell = (value) => {
    const s = value == null ? '' : String(value);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const germanDate = (iso) => {
    if (!iso) return '';
    const [y, m, d] = String(iso).split('-');
    return y && m && d ? `${d}.${m}.${y}` : iso;
};

/** Wert einer Buchung in Euro — Menge × Einkaufspreis des Artikels (null = kein Preis hinterlegt). */
export function wastageValue(item, priceByBarcode) {
    const price = priceByBarcode?.get(item.barcode);
    const qty = parseFloat(item.quantity);
    if (price == null || isNaN(qty)) return null;
    return qty * price;
}

export function buildWastageCsv(items, priceByBarcode) {
    const rows = [...items].sort((a, b) =>
        (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '')
    );

    const lines = rows.map(item => {
        const value = wastageValue(item, priceByBarcode);
        const qty = parseFloat(item.quantity);
        return [
            germanDate(item.date),
            item.article_name,
            item.barcode,
            isNaN(qty) ? '' : String(qty).replace('.', ','),
            item.unit || 'Stück',
            item.type,
            value == null ? '' : value.toFixed(2).replace('.', ','),
            item.notes,
            item.noted_by,
            item.template_name,
        ].map(escapeCell).join(';');
    });

    return [HEADER.join(';'), ...lines].join('\r\n');
}

/** Schwund_2026.csv bzw. Schwund_2026-12.csv */
export function wastageCsvFilename(period) {
    return `Schwund_${period}.csv`;
}