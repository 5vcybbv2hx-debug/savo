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

/** Netto-Preis je Einzeleinheit — bei Gebinden über unit_size umgerechnet. */
export function baseUnitPrice(line) {
    const price = Number(line?.unit_price_net);
    if (!Number.isFinite(price) || price <= 0) return null;
    const size = Number(line?.unit_size);
    return size > 0 ? price / size : price;
}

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

/** Preisverlauf je Einheit für einen Artikel. */
export function priceSeries(lines = [], key) {
    if (!key) return [];
    return lines
        .filter(line => isGoods(line) && articleKey(line) === key)
        .map(line => ({
            date: String(line.receipt_date || ''),
            price: baseUnitPrice(line),
            supplier: supplierOf(line),
        }))
        .filter(point => point.date && point.price != null)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(point => ({ ...point, price: round4(point.price) }));
}

/** Veränderung des letzten gegenüber dem ersten Preis in Prozent. */
export function priceChange(series = []) {
    if (series.length < 2) return null;
    const first = series[0];
    const last = series[series.length - 1];
    if (!first.price) return null;
    return {
        pct: round2(((last.price - first.price) / first.price) * 100),
        first: first.price,
        last: last.price,
        firstDate: first.date,
        lastDate: last.date,
    };
}

/** Artikel, deren Preis je Einheit um mehr als `threshold` Prozent gestiegen ist. */
export function priceIncreases(lines = [], threshold = 10) {
    return articleIndex(lines)
        .map(article => {
            const change = priceChange(priceSeries(lines, article.key));
            return change && change.pct > threshold
                ? { key: article.key, name: article.name, ...change }
                : null;
        })
        .filter(Boolean)
        .sort((a, b) => b.pct - a.pct);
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