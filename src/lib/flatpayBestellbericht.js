import ExcelJS from 'exceljs';

/* ── flatpay-Bestellbericht (xlsx) → Tageswerte + Kassenkontrolle ─────────── */

const REQUIRED_COLUMNS = [
    'Datum des Verkaufs',
    'Bestell-Nr.',
    'Mitarbeiter',
    'Zahlungstyp',
    'Status',
    'Rabatt (EUR)',
    'Bruttobetrag (EUR)',
];

const COL = {
    date: 'datum des verkaufs',
    bon: 'bestell-nr.',
    employee: 'mitarbeiter',
    payment: 'zahlungstyp',
    status: 'status',
    discount: 'rabatt (eur)',
    gross: 'bruttobetrag (eur)',
};

const DISCOUNT_THRESHOLD = 0.22;
const STORNO_THRESHOLD = 3;
const STORNO_EXEMPT = 'hugi';

const norm = (key) => String(key ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** ExcelJS-Zellwert auf einen einfachen Wert reduzieren */
function cellValue(value) {
    if (value == null) return null;
    if (value instanceof Date) return value;
    if (typeof value === 'object') {
        if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
        if ('text' in value) return value.text;
        if ('result' in value) return cellValue(value.result);
        return null;
    }
    return value;
}

/** Arbeitsblatt → Zeilenobjekte (Kopfzeile = Schlüssel, fehlende Zellen = null) */
function sheetToRows(worksheet) {
    const headers = (worksheet.getRow(1).values || []).slice(1).map(cellValue);
    const rows = [];
    worksheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const values = row.values.slice(1);
        const entry = {};
        headers.forEach((header, idx) => {
            if (header !== '' && header != null) entry[String(header)] = values[idx] ?? null;
        });
        rows.push(entry);
    });
    return rows;
}

/** Excel-Seriennummer (Tage seit 1899-12-30) → Wanduhr-Komponenten */
function serialParts(serial) {
    if (!Number.isFinite(serial) || serial <= 0) return null;
    const date = new Date(Math.round((serial - 25569) * 86400000));
    if (Number.isNaN(date.getTime())) return null;
    return {
        y: date.getUTCFullYear(),
        m: date.getUTCMonth() + 1,
        d: date.getUTCDate(),
        H: date.getUTCHours(),
        M: date.getUTCMinutes(),
        S: date.getUTCSeconds(),
    };
}
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');

/** Zahl aus Exportzelle: 12.5 · "12,50" · "1.234,56" · "12,50 €" */
function toNumber(value) {
    if (value == null || value === '') return 0;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    let s = String(value).replace(/[€\s]/g, '');
    if (!s) return 0;
    if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
    else if (s.includes(',')) s = s.replace(',', '.');
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
}

/** Verkaufszeitpunkt aus Zelle (Date · Excel-Seriennummer · Text) */
function parseSaleDate(value) {
    if (value == null || value === '') return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value === 'number') {
        const parts = serialParts(value);
        if (!parts) return null;
        return new Date(parts.y, parts.m - 1, parts.d, parts.H || 0, parts.M || 0, Math.floor(parts.S || 0));
    }
    const s = String(value).trim();
    if (!s) return null;
    let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    return null;
}

/** Geschäftstag: vor 06:00 gehört zur Nacht davor */
function businessDate(soldAt) {
    const d = new Date(soldAt);
    if (d.getHours() < 6) d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function paymentGroup(paymentType) {
    const p = String(paymentType ?? '').toLowerCase();
    if (p.includes('cash')) return 'cash';
    if (p.includes('card')) return 'card';
    if (p.includes('other')) return 'other';
    return null;
}

/** Erstattung? Bruttobetrag steht im Bericht positiv, muss aber abgezogen werden. */
function isRefund(paymentType) {
    return /refund|erstattung/i.test(String(paymentType ?? ''));
}

function emptyDay(business_date) {
    return {
        business_date,
        revenue_cash: 0,
        revenue_ec: 0,
        other_total: 0,
        refund_total: 0,
        order_count: 0,
        storno_count: 0,
        storno_sum: 0,
    };
}

/**
 * Liest Arbeitsmappe (ArrayBuffer) und liefert Tageswerte + Kassenkontrolle.
 * Wirft bei fehlenden Pflichtspalten "Kein flatpay-Bestellbericht".
 */
export async function parseBestellberichtFile(buffer) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets?.[0];
    if (!worksheet) throw new Error('Kein flatpay-Bestellbericht');

    const rawRows = sheetToRows(worksheet);
    if (!rawRows.length) throw new Error('Kein flatpay-Bestellbericht');

    const headerKeys = new Set(Object.keys(rawRows[0] || {}).map(norm));
    const missing = REQUIRED_COLUMNS.filter((c) => !headerKeys.has(norm(c)));
    if (missing.length) throw new Error('Kein flatpay-Bestellbericht');

    const days = new Map();
    const discountHints = [];
    const stornoByEmployee = new Map();

    rawRows.forEach((raw) => {
        const row = {};
        Object.entries(raw).forEach(([key, value]) => { row[norm(key)] = value; });

        const soldAt = parseSaleDate(row[COL.date]);
        if (!soldAt) return; // Fußzeile ("Gesamtbetrag", "Zeitraum:", leere Zeilen)

        const dayKey = businessDate(soldAt);
        const day = days.get(dayKey) || emptyDay(dayKey);
        days.set(dayKey, day);

        const status = String(row[COL.status] ?? '').trim().toLowerCase();
        const gross = round2(toNumber(row[COL.gross]));
        const discount = round2(toNumber(row[COL.discount]));
        const employee = String(row[COL.employee] ?? '').trim();

        if (status === 'cancelled') {
            day.storno_count += 1;
            day.storno_sum = round2(day.storno_sum + gross);
            const key = employee || 'Unbekannt';
            const entry = stornoByEmployee.get(key) || { name: key, count: 0, sum: 0 };
            entry.count += 1;
            entry.sum = round2(entry.sum + gross);
            stornoByEmployee.set(key, entry);
        } else if (status === 'complete') {
            day.order_count += 1;
            const group = paymentGroup(row[COL.payment]);
            const signed = isRefund(row[COL.payment]) ? -gross : gross;
            if (group === 'cash') day.revenue_cash = round2(day.revenue_cash + signed);
            else if (group === 'card') day.revenue_ec = round2(day.revenue_ec + signed);
            else if (group === 'other') day.other_total = round2(day.other_total + signed);
            if (signed < 0) day.refund_total = round2(day.refund_total + Math.abs(gross));
        }

        if (discount > 0) {
            const base = gross + discount;
            const share = base > 0 ? discount / base : 0;
            if (share > DISCOUNT_THRESHOLD) {
                discountHints.push({
                    bon: String(row[COL.bon] ?? '').trim(),
                    employee: employee || 'Unbekannt',
                    amount: discount,
                    percent: round2(share * 100),
                });
            }
        }
    });

    if (!days.size) throw new Error('Kein flatpay-Bestellbericht');

    const stornoHints = Array.from(stornoByEmployee.values())
        .filter((e) => e.count >= STORNO_THRESHOLD && !e.name.toLowerCase().includes(STORNO_EXEMPT))
        .sort((a, b) => b.count - a.count || b.sum - a.sum);

    return {
        days: Array.from(days.values()).sort((a, b) => a.business_date.localeCompare(b.business_date)),
        discountHints,
        stornoHints,
        hintCount: discountHints.length + stornoHints.length,
    };
}