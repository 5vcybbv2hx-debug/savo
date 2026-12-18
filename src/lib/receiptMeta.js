/**
 * Zusatzangaben zu Lieferantenbelegen.
 *
 * AccountingReceipt hat keine Felder für Belegart-Details, Positionen, Pfand,
 * Fracht, Energiepauschale oder Rabatt. Damit das Schema unverändert bleibt,
 * liegen diese Angaben als kompakter Marker im Feld `notes` und werden hier
 * geschrieben und gelesen.
 */
const MARKER = '[[savo]]';

export const RECEIPT_KINDS = {
    rechnung:     { label: 'Rechnung',     receipt_type: 'Eingangsrechnung' },
    lieferschein: { label: 'Lieferschein', receipt_type: 'Sonstiges' },
    gutschrift:   { label: 'Gutschrift',   receipt_type: 'Sonstiges' },
};

export const UNIT_LABELS = {
    Ka: 'Kasten', Fl: 'Flasche', Do: 'Dose', Fa: 'Fass', Ba: 'Bag in Box', St: 'Stück',
};

export const NON_ARTICLE_KINDS = ['pfand', 'fracht', 'energie', 'rabatt'];

export function toNum(value) {
    if (value == null || value === '') return null;
    const n = Number(value);
    return isNaN(n) ? null : n;
}

export const kindLabel = kind => (RECEIPT_KINDS[kind] || RECEIPT_KINDS.rechnung).label;

export const receiptTypeForKind = kind => (RECEIPT_KINDS[kind] || RECEIPT_KINDS.rechnung).receipt_type;

export function withReceiptMeta(notes, meta) {
    const m = meta || {};
    const text = String(notes || '').split(MARKER)[0].trim();
    const payload = {
        kind: RECEIPT_KINDS[m.kind] ? m.kind : 'rechnung',
        deposit_total: toNum(m.deposit_total) || 0,
        freight: toNum(m.freight) || 0,
        energy_fee: toNum(m.energy_fee) || 0,
        discount_total: toNum(m.discount_total) || 0,
    };
    return `${text}${text ? ' ' : ''}${MARKER}${JSON.stringify(payload)}`;
}

export function parseReceiptMeta(receipt) {
    const notes = String(receipt?.notes || '');
    const idx = notes.indexOf(MARKER);
    const base = { kind: 'rechnung', deposit_total: 0, freight: 0, energy_fee: 0, discount_total: 0, text: notes };
    if (idx === -1) return base;
    try {
        const parsed = JSON.parse(notes.slice(idx + MARKER.length)) || {};
        return {
            kind: RECEIPT_KINDS[parsed.kind] ? parsed.kind : 'rechnung',
            deposit_total: toNum(parsed.deposit_total) || 0,
            freight: toNum(parsed.freight) || 0,
            energy_fee: toNum(parsed.energy_fee) || 0,
            discount_total: toNum(parsed.discount_total) || 0,
            text: notes.slice(0, idx).trim(),
        };
    } catch {
        return base;
    }
}

/** Lieferscheine werden gespeichert, aber nie als Ausgabe gebucht. */
export const isExpenseReceipt = receipt => parseReceiptMeta(receipt).kind !== 'lieferschein';

// ── Artikelabgleich ────────────────────────────────────────────────────────────
export const normalizeName = s => String(s || '').toLowerCase().replace(/[^0-9a-zäöü]+/g, ' ').trim();
const compact = s => normalizeName(s).replace(/\s+/g, '');

/**
 * Artikelnummern eines Lieferanten als Einzelnummern.
 * Bei Mebold steht z. B. "03147,03335" — die erste Nummer ist die Hauptnummer,
 * alle weiteren sind Alternativen.
 */
const splitNumbers = value => (Array.isArray(value) ? value : [value])
    .flatMap(v => String(v || '').split(','))
    .map(compact)
    .filter(Boolean);

function supplierNumbers(article, supplierName) {
    const map = article.supplier_article_numbers || {};
    const wanted = normalizeName(supplierName);
    const ownKey = Object.keys(map).find(key => normalizeName(key) === wanted);
    const out = [];
    Object.entries(map).forEach(([key, value]) => {
        splitNumbers(value).forEach((num, index) => {
            out.push({ number: num, primary: key === ownKey && index === 0 });
        });
    });
    // Hauptnummern zuerst, damit ein Haupttreffer einen Alternativtreffer schlägt
    return out.sort((a, b) => Number(b.primary) - Number(a.primary));
}

/**
 * Beim Lieferanten hinterlegte Artikelbezeichnungen.
 * Der Lieferant des Belegs steht vorn, damit er gleichnamige Einträge schlägt.
 */
function supplierNames(article, supplierName) {
    const wanted = normalizeName(supplierName);
    const details = Array.isArray(article.supplier_details) ? article.supplier_details : [];
    return details
        .map(entry => ({
            name: normalizeName(entry?.supplier_article_name),
            own: !!wanted && normalizeName(entry?.supplier_name) === wanted,
        }))
        .filter(entry => entry.name.length > 0)
        .sort((a, b) => Number(b.own) - Number(a.own));
}

export function matchArticleForLine(line, articles, supplierName) {
    const number = compact(line?.supplier_article_number);
    if (number) {
        const byNumber = articles.find(a => supplierNumbers(a, supplierName).some(n => n.number === number));
        if (byNumber) {
            const hit = supplierNumbers(byNumber, supplierName).find(n => n.number === number);
            return { article: byNumber, source: hit?.primary ? 'artikelnummer' : 'artikelnummer_alternativ' };
        }
    }

    const name = normalizeName(line?.description);
    if (name.length < 3) return null;

    // Lieferantenbezeichnung: so heißt der Artikel auf der Lieferantenrechnung
    const bySupplierName = articles.find(a => supplierNames(a, supplierName).some(n => n.name === name));
    if (bySupplierName) return { article: bySupplierName, source: 'lieferantenbezeichnung' };

    const bySupplierNameLoose = articles.find(a => supplierNames(a, supplierName).some(n => (
        n.name.length >= 5 && (name.includes(n.name) || n.name.includes(name))
    )));
    if (bySupplierNameLoose) return { article: bySupplierNameLoose, source: 'lieferantenbezeichnung' };

    const exact = articles.find(a => normalizeName(a.name) === name);
    if (exact) return { article: exact, source: 'name' };
    const loose = articles.find(a => {
        const articleName = normalizeName(a.name);
        return articleName.length >= 5 && (name.includes(articleName) || articleName.includes(name));
    });
    if (loose) return { article: loose, source: 'name' };
    return null;
}

export function lineUnitsPerPack(line) {
    const units = Number(line?.units_per_pack);
    return units > 0 ? units : 1;
}

/** Netto-Einkaufspreis je Einzeleinheit. */
export function lineUnitPriceNet(line) {
    const units = lineUnitsPerPack(line);
    const qty = Number(line?.quantity) || 0;
    const total = toNum(line?.line_total_net);
    if (qty > 0 && total != null && total > 0) return total / (qty * units);
    return toNum(line?.unit_price_net) || 0;
}

/** Prüfliste je Belegzeile — Grundlage für den Dialog. */
export function buildLineDecisions(lines, articles, supplierName) {
    return (lines || []).map(line => {
        const kind = NON_ARTICLE_KINDS.includes(line?.line_kind) ? line.line_kind : 'artikel';
        const eligible = kind === 'artikel';
        const match = eligible ? matchArticleForLine(line, articles, supplierName) : null;
        const unitPrice = eligible ? lineUnitPriceNet(line) : 0;
        const current = match ? toNum(match.article?.purchase_price) : null;
        // Ein Alternativartikel überschreibt den Hauptpreis nicht automatisch.
        const isAlternative = match?.source === 'artikelnummer_alternativ';
        return {
            line,
            eligible,
            article_id: match?.article?.id || '',
            match_source: match?.source || '',
            unit_price_net: unitPrice,
            checked: eligible && !!match && !isAlternative && unitPrice > 0 && (current == null || Math.abs(current - unitPrice) > 0.001),
        };
    });
}