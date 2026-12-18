/**
 * Belege-Statistik — reine Auswertungen auf ReceiptLine-Datensätzen.
 *
 * Wareneinsatz = Summe line_net aller Positionen mit is_deposit = false
 * und is_non_goods = false. Pfand wird immer getrennt geführt.
 * Preise sind netto; bei Kasten/Karton wird über unit_size auf die
 * Einzeleinheit (z. B. Flasche) umgerechnet.
 */
import { format, subMonths } from 'date-fns';

const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const round4 = n => Math.round((n + Number.EPSILON) * 10000) / 10000;
const num = v => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
};

export const monthOf = date => String(date || '').slice(0, 7);
export const lineNet = line => num(line?.line_net);
export const isDeposit = line => !!line?.is_deposit;
export const isGoods = line => !line?.is_deposit && !line?.is_non_goods;

/** Gebindegröße einer Position — 1,0 = Einzelstück. */
export const unitSize = line => {
    const size = Number(line?.unit_size);
    return Number.isFinite(size) && size > 0 ? size : 1;
};

/**
 * Netto-Preis je Einzeleinheit: immer unit_price_net ÷ unit_size.
 * Nie line_net ÷ quantity — sonst werden Gebinde und Einzelstücke gemischt.
 */
export function baseUnitPrice(line) {
    const price = Number(line?.unit_price_net);
    if (!Number.isFinite(price) || price <= 0) return null;
    return price / unitSize(line);
}

/** Einheit der Belegzeile (Kürzel vom Lieferanten, z. B. KI, NE, ST, Ka). */
export const lineUnit = line => String(line?.unit || '').trim() || 'St';

/**
 * Einheiten, bei denen unit_size ein Gewicht in Kilogramm ist.
 * Getränkegebinde (Ka, Fl, Do, Fa, Ba …) tragen dort Liter und bleiben außen vor.
 */
const WEIGHT_UNITS = new Set(['kg', 'KI', 'Kt', 'KT', 'KS', 'NE', 'PG', 'ST', 'St', 'Gl', 'GL']);

export const isWeightLine = line => WEIGHT_UNITS.has(lineUnit(line)) && Number(line?.unit_size) > 0;

/** Netto-Preis je kg: line_net ÷ (quantity × unit_size) — nur bei Gewichtsgebinden. */
export function pricePerKg(line) {
    if (!isWeightLine(line)) return null;
    const quantity = num(line?.quantity);
    const size = Number(line?.unit_size);
    if (!(quantity > 0) || !(size > 0)) return null;
    const total = lineNet(line) > 0 ? lineNet(line) : num(line?.unit_price_net) * quantity;
    if (!(total > 0)) return null;
    return total / (quantity * size);
}

/** Ab dieser Veränderung gilt ein Sprung als Ausreißer (Einheit prüfen). */
export const OUTLIER_PCT = 50;

/** Schlüssel einer Position: Artikel-ID, sonst die Belegbezeichnung. */
export function articleKey(line) {
    if (line?.article_id) return line.article_id;
    const name = String(line?.description || '').trim().toLowerCase();
    return name ? `desc:${name}` : null;
}

export const articleName = line => String(line?.description || '').trim() || 'Ohne Bezeichnung';
export const supplierOf = line => String(line?.supplier_name || '').trim() || 'Ohne Lieferant';

/** Position braucht noch eine Zuordnung zum Artikelstamm. */
export const needsAssignment = line =>
    !line?.article_id && line?.match_status !== 'nicht_unser_artikel';

/** Die letzten `count` Monate bis einschließlich `month` (yyyy-MM). */
export function monthsBack(month, count = 6) {
    const base = new Date(`${month}-01T00:00:00`);
    return Array.from({ length: count }, (_, i) => format(subMonths(base, count - 1 - i), 'yyyy-MM'));
}

export const monthShort = month => {
    const d = new Date(`${month}-01T00:00:00`);
    return format(d, 'MMM yy');
};

/** Kennzahlen einer Positionsliste. */
export function summarize(lines = []) {
    let purchaseNet = 0;
    let goodsNet = 0;
    let nonGoodsNet = 0;
    let depositNet = 0;
    let openCount = 0;
    const receipts = new Set();

    lines.forEach(line => {
        const net = lineNet(line);
        purchaseNet += net;
        if (isDeposit(line)) depositNet += net;
        else if (line?.is_non_goods) nonGoodsNet += net;
        else goodsNet += net;
        if (line?.receipt_id) receipts.add(line.receipt_id);
        if (needsAssignment(line)) openCount += 1;
    });

    return {
        purchaseNet: round2(purchaseNet),
        goodsNet: round2(goodsNet),
        nonGoodsNet: round2(nonGoodsNet),
        depositNet: round2(depositNet),
        receipts: receipts.size,
        openCount,
    };
}

/** Wareneinsatz je Monat, gestapelt nach Lieferant (Top 6, Rest als „Weitere“). */
export function goodsByMonth(lines = [], months = []) {
    const totals = new Map();
    const cells = new Map();

    lines.filter(isGoods).forEach(line => {
        const month = monthOf(line.receipt_date);
        if (!months.includes(month)) return;
        const supplier = supplierOf(line);
        totals.set(supplier, (totals.get(supplier) || 0) + lineNet(line));
        const key = `${month}|${supplier}`;
        cells.set(key, (cells.get(key) || 0) + lineNet(line));
    });

    const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
    const top = ranked.slice(0, 6);
    const rest = ranked.slice(6);

    const rows = months.map(month => {
        const row = { month };
        top.forEach(supplier => { row[supplier] = round2(cells.get(`${month}|${supplier}`) || 0); });
        if (rest.length > 0) {
            row.Weitere = round2(rest.reduce((sum, supplier) => sum + (cells.get(`${month}|${supplier}`) || 0), 0));
        }
        return row;
    });

    return { rows, suppliers: rest.length > 0 ? [...top, 'Weitere'] : top };
}

/** Wareneinsatz je Warengruppe. */
export function goodsByGroup(lines = []) {
    const map = new Map();
    lines.filter(isGoods).forEach(line => {
        const group = String(line.group || '').trim() || 'Ohne Gruppe';
        map.set(group, (map.get(group) || 0) + lineNet(line));
    });
    return [...map.entries()]
        .map(([name, value]) => ({ name, value: round2(value) }))
        .filter(entry => entry.value !== 0)
        .sort((a, b) => b.value - a.value);
}

/** Alle Artikel im Zeitfenster — Grundlage für Suche und Preisentwicklung. */
export function articleIndex(lines = []) {
    const map = new Map();
    lines.filter(isGoods).forEach(line => {
        const key = articleKey(line);
        if (!key) return;
        const entry = map.get(key) || {
            key,
            name: articleName(line),
            article_id: line.article_id || null,
            suppliers: new Set(),
            count: 0,
            last_date: '',
        };
        entry.suppliers.add(supplierOf(line));
        entry.count += 1;
        if (String(line.receipt_date || '') > entry.last_date) entry.last_date = String(line.receipt_date || '');
        map.set(key, entry);
    });
    return [...map.values()]
        .map(entry => ({ ...entry, suppliers: [...entry.suppliers] }))
        .sort((a, b) => b.last_date.localeCompare(a.last_date));
}

/** Kennung einer Preisgruppe: gleicher Lieferant und gleiche Einheit. */
export const priceGroupId = line => `${supplierOf(line)}|${lineUnit(line)}`;

/**
 * Preisverläufe je Artikel — getrennt nach Lieferant und Einheit.
 * Eine Edeka-Position (Stück) läuft nie gegen eine Metro-Position (Kiste).
 */
export function priceGroups(lines = [], key) {
    if (!key) return [];
    const map = new Map();

    lines.filter(line => isGoods(line) && articleKey(line) === key).forEach(line => {
        const price = baseUnitPrice(line);
        const date = String(line.receipt_date || '');
        if (price == null || !date) return;
        const id = priceGroupId(line);
        const entry = map.get(id) || { id, supplier: supplierOf(line), unit: lineUnit(line), points: [] };
        entry.points.push({ date, price: round4(price), supplier: supplierOf(line) });
        map.set(id, entry);
    });

    return [...map.values()]
        .map(entry => {
            const series = entry.points.sort((a, b) => a.date.localeCompare(b.date));
            return { ...entry, series, change: priceChange(series) };
        })
        .sort((a, b) => b.series.length - a.series.length || a.supplier.localeCompare(b.supplier));
}

/** Veränderung des letzten gegenüber dem ersten Preis in Prozent. */
export function priceChange(series = []) {
    if (series.length < 2) return null;
    const first = series[0];
    const last = series[series.length - 1];
    if (!first.price) return null;
    const pct = round2(((last.price - first.price) / first.price) * 100);
    return {
        pct,
        first: first.price,
        last: last.price,
        firstDate: first.date,
        lastDate: last.date,
        outlier: Math.abs(pct) > OUTLIER_PCT,
    };
}

/**
 * Preissprünge über `threshold` Prozent — je Lieferant und Einheit gerechnet.
 * Sprünge über 50 % sind meist eine falsche Einheit und werden als Ausreißer markiert.
 */
export function priceIncreases(lines = [], threshold = 10) {
    return articleIndex(lines)
        .flatMap(article => priceGroups(lines, article.key)
            .map(group => {
                const change = group.change;
                if (!change || change.pct <= threshold) return null;
                return {
                    key: `${article.key}::${group.id}`,
                    articleKey: article.key,
                    groupId: group.id,
                    name: article.name,
                    supplier: group.supplier,
                    unit: group.unit,
                    ...change,
                };
            })
            .filter(Boolean))
        .sort((a, b) => Number(a.outlier) - Number(b.outlier) || b.pct - a.pct);
}

/**
 * Vergleichsbasis zwischen Lieferanten: Preis je kg (nur Gewichtsgebinde).
 * Je Lieferant der letzte bekannte Kilopreis samt Veränderung.
 */
export function kgComparison(lines = [], key) {
    if (!key) return [];
    const map = new Map();

    lines.filter(line => isGoods(line) && articleKey(line) === key).forEach(line => {
        const perKg = pricePerKg(line);
        const date = String(line.receipt_date || '');
        if (perKg == null || !date) return;
        const supplier = supplierOf(line);
        const entry = map.get(supplier) || { supplier, points: [] };
        entry.points.push({ date, price: round4(perKg) });
        map.set(supplier, entry);
    });

    return [...map.values()]
        .map(entry => {
            const points = entry.points.sort((a, b) => a.date.localeCompare(b.date));
            const last = points[points.length - 1];
            return { supplier: entry.supplier, points, price: last.price, date: last.date, change: priceChange(points) };
        })
        .sort((a, b) => a.price - b.price);
}

/** Artikel, die bei mehreren Lieferanten gekauft wurden — mit günstigstem Preis. */
export function supplierComparison(lines = []) {
    const map = new Map();

    lines.filter(isGoods).forEach(line => {
        const key = articleKey(line);
        const price = baseUnitPrice(line);
        if (!key || price == null) return;

        const entry = map.get(key) || { key, name: articleName(line), suppliers: new Map() };
        const supplier = supplierOf(line);
        const known = entry.suppliers.get(supplier);
        if (!known || price < known.price) {
            entry.suppliers.set(supplier, { supplier, price: round4(price), date: String(line.receipt_date || '') });
        }
        map.set(key, entry);
    });

    return [...map.values()]
        .map(entry => {
            const suppliers = [...entry.suppliers.values()].sort((a, b) => a.price - b.price);
            return {
                key: entry.key,
                name: entry.name,
                suppliers,
                cheapest: suppliers[0],
                savings: round4(suppliers[suppliers.length - 1].price - suppliers[0].price),
            };
        })
        .filter(entry => entry.suppliers.length >= 2)
        .sort((a, b) => b.savings - a.savings || a.name.localeCompare(b.name));
}

/** Pfand: Belastungen, Gutschriften und Saldo je Lieferant. */
export function depositBalance(lines = []) {
    const map = new Map();

    lines.filter(isDeposit).forEach(line => {
        const supplier = supplierOf(line);
        const entry = map.get(supplier) || { supplier, charges: 0, credits: 0 };
        const net = lineNet(line);
        if (net >= 0) entry.charges += net;
        else entry.credits += Math.abs(net);
        map.set(supplier, entry);
    });

    const rows = [...map.values()]
        .map(entry => ({
            supplier: entry.supplier,
            charges: round2(entry.charges),
            credits: round2(entry.credits),
            balance: round2(entry.charges - entry.credits),
        }))
        .sort((a, b) => b.balance - a.balance);

    const charges = round2(rows.reduce((sum, row) => sum + row.charges, 0));
    const credits = round2(rows.reduce((sum, row) => sum + row.credits, 0));

    return { rows, total: { charges, credits, balance: round2(charges - credits) } };
}

/** Positionen ohne Artikel-Verknüpfung. */
export const openLines = (lines = []) => lines.filter(needsAssignment);

export { round2, round4 };