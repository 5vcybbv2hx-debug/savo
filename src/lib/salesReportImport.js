/**
 * salesReportImport.js — Verkaufsberichte einlesen (Gastware-Artikelstatistik
 * und flatpay-Verkaufsübersicht nach Produkt).
 *
 * CSV wird hier lokal und exakt gelesen; PDF/xlsx kommen als bereits
 * ausgelesene Zeilen herein und werden mit denselben Regeln normalisiert:
 * Kopfzeilen ("Artikelstatistik 2026", "(Gastware)", Spaltenüberschriften),
 * leere Trennzeilen und Summenzeilen fallen raus. Keine Zeile wird wegen einer
 * fehlenden Artikelnummer verworfen — die Zuordnung passiert erst danach.
 */

const MONTHS = {
    januar: 1, februar: 2, 'märz': 3, maerz: 3, april: 4, mai: 5, juni: 6,
    juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12,
};

const MONTH_RE = /\b(januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)\s+(\d{4})\b/;

const HEADER_HINTS = {
    vat: /mwst|ust|steuer/,
    number: /art(?:ikel)?[\s.-]*(?:nr|nummer)|^nr\.?$/,
    quantity: /menge|anzahl|stück|verkauft/,
    unit: /^(?:einheit|einh\.?|me)$/,
    revenue: /umsatz|betrag|brutto|erlös|summe/,
    name: /bezeichnung|artikel|produkt|^name$/,
};
const HINT_ORDER = ['vat', 'number', 'quantity', 'unit', 'revenue', 'name'];

const SKIP_NAME = /^(?:summe|summen|gesamt|gesamtsumme|zwischensumme|übertrag|total|artikelstatistik|artikel\s*statistik|gastware|zeitraum|datum|seite|erstellt|gedruckt|filiale|kasse|bon-?nr)/i;

export const FORMAT_LABELS = {
    gastware: 'Gastware · Artikelstatistik',
    flatpay: 'flatpay · Verkaufsübersicht nach Produkt',
    unbekannt: 'Format unklar',
};

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const pad2 = (n) => String(n).padStart(2, '0');

/** "1.234,56 €" · "12,5" · "1.234" · 12.5 → Zahl */
export function toNumber(value) {
    if (value == null || value === '') return 0;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    let s = String(value).replace(/[€\s%]/g, '').replace(/'/g, '');
    if (!s) return 0;
    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma > -1 && lastDot > -1) {
        s = lastComma > lastDot
            ? s.replace(/\./g, '').replace(',', '.')
            : s.replace(/,/g, '');
    } else if (lastComma > -1) {
        s = s.replace(',', '.');
    } else if (lastDot > -1 && /^\d{1,3}(\.\d{3})+$/.test(s)) {
        s = s.replace(/\./g, '');
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
}

function splitLine(line, delim) {
    const out = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quoted) {
            if (ch === '"') {
                if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
            } else cur += ch;
        } else if (ch === '"') {
            quoted = true;
        } else if (ch === delim) {
            out.push(cur);
            cur = '';
        } else cur += ch;
    }
    out.push(cur);
    return out.map((c) => c.trim());
}

/** CSV → Zeilen (Trennzeichen ; , oder Tab wird erkannt) */
export function parseCsv(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const sample = lines.slice(0, 12).join('\n');
    const counts = [';', '\t', ','].map((d) => ({ d, n: sample.split(d).length - 1 }));
    counts.sort((a, b) => b.n - a.n);
    const delim = counts[0].n > 0 ? counts[0].d : ';';
    return lines.map((line) => splitLine(line, delim)).filter((cells) => cells.some((c) => c !== ''));
}

const normalizeHeader = (cell) => String(cell || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[€%]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function mapColumns(cells) {
    const map = {};
    (cells || []).forEach((cell, idx) => {
        const c = normalizeHeader(cell);
        if (!c) return;
        for (const key of HINT_ORDER) {
            if (map[key] == null && HEADER_HINTS[key].test(c)) {
                map[key] = idx;
                return;
            }
        }
    });
    return map;
}

function findHeader(rows) {
    for (let i = 0; i < rows.length; i++) {
        const map = mapColumns(rows[i]);
        const keys = Object.keys(map).length;
        if (map.name != null && (map.quantity != null || map.revenue != null) && keys >= 2) {
            return { headerIndex: i, map };
        }
    }
    return { headerIndex: -1, map: {} };
}

/** Gastware-Artikelstatistik oder flatpay-Verkaufsübersicht? */
export function detectFormat(rows) {
    const { headerIndex, map } = findHeader(rows);
    const nameHeader = headerIndex >= 0 && map.name != null
        ? normalizeHeader(rows[headerIndex][map.name])
        : '';
    if (/produkt/.test(nameHeader)) return 'flatpay';
    if (/bezeichnung|artikel/.test(nameHeader)) return 'gastware';
    const text = (rows || []).flat().join(' ').toLowerCase();
    if (/artikelstatistik|gastware/.test(text)) return 'gastware';
    if (/verkaufsübersicht|flatpay|nach produkt/.test(text)) return 'flatpay';
    if (headerIndex >= 0 && map.number != null) return 'gastware';
    return 'unbekannt';
}

function isoDate(y, m, d) {
    if (!y || !m || !d || m > 12 || d > 31) return null;
    return `${y}-${pad2(m)}-${pad2(d)}`;
}

function lastDayOfMonth(year, month) {
    if (!year || !month || month > 12) return null;
    const day = new Date(year, month, 0).getDate();
    return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Berichtsdatum bzw. Zeitraum-Ende aus Text (Kopfzeilen, Dateiname) */
export function parseReportDateFromText(text) {
    const s = String(text || '');
    if (!s) return null;
    let m = s.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})\s*(?:-|–|—|bis)\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/i);
    if (m) return isoDate(+m[6], +m[5], +m[4]);
    m = s.match(/(\d{4})-(\d{2})-(\d{2})\s*(?:bis|–|—|-)\s*(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[4]}-${m[5]}-${m[6]}`;
    m = s.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    if (m) return isoDate(+m[3], +m[2], +m[1]);
    m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/(?:^|\D)(\d{4})-(\d{2})(?!\d)/);
    if (m) return lastDayOfMonth(+m[1], +m[2]);
    m = s.toLowerCase().match(MONTH_RE);
    if (m) return lastDayOfMonth(+m[2], MONTHS[m[1]]);
    m = s.match(/\b(\d{1,2})\/(\d{4})\b/);
    if (m) return lastDayOfMonth(+m[2], +m[1]);
    return null;
}

function rowToItem(cells, map) {
    if (!cells || cells.every((c) => !String(c ?? '').trim())) return null;
    const name = String(cells[map.name] ?? '').trim();
    if (!name || SKIP_NAME.test(name) || /^\(.*\)$/.test(name)) return null;
    const quantity = map.quantity != null ? toNumber(cells[map.quantity]) : 0;
    const revenue = map.revenue != null ? toNumber(cells[map.revenue]) : 0;
    if (!quantity && !revenue) return null;

    const item = {
        article_number: map.number != null ? String(cells[map.number] ?? '').trim() : '',
        name,
        quantity,
        unit: map.unit != null ? String(cells[map.unit] ?? '').trim() : '',
        revenue: round2(revenue),
    };
    const vat = map.vat != null ? toNumber(cells[map.vat]) : 0;
    if (vat > 0) {
        if (vat <= 30) item.vat_rate = vat;
        else item.vat_amount = round2(vat);
    }
    return item;
}

/** CSV-Zeilen → { format, items, reportDate } */
export function itemsFromTable(rows, fileName = '') {
    const { headerIndex, map } = findHeader(rows);
    const format = detectFormat(rows);

    const items = [];
    if (headerIndex >= 0) {
        for (let i = headerIndex + 1; i < rows.length; i++) {
            const item = rowToItem(rows[i], map);
            if (item) items.push(item);
        }
    }

    const head = headerIndex >= 0
        ? rows.slice(0, headerIndex + 1).flat().join(' ')
        : (rows || []).slice(0, 15).flat().join(' ');
    const reportDate = parseReportDateFromText(head) || parseReportDateFromText(fileName);

    return { format, items, reportDate };
}

/** Auslesung (PDF/xlsx) → dieselbe Form wie itemsFromTable */
export function itemsFromExtraction(output, fileName = '') {
    const raw = Array.isArray(output?.items) ? output.items : [];
    const items = [];

    for (const it of raw) {
        const name = String(it?.name ?? it?.description ?? '').trim();
        if (!name || SKIP_NAME.test(name) || /^\(.*\)$/.test(name)) continue;
        const quantity = toNumber(it?.quantity);
        const revenue = toNumber(it?.revenue);
        if (!quantity && !revenue) continue;

        const item = {
            article_number: String(it?.article_number ?? it?.article_no ?? '').trim(),
            name,
            quantity,
            unit: String(it?.unit ?? '').trim(),
            revenue: round2(revenue),
        };
        const vat = toNumber(it?.vat_rate ?? it?.vat);
        if (vat > 0) {
            if (vat <= 30) item.vat_rate = vat;
            else item.vat_amount = round2(vat);
        }
        items.push(item);
    }

    const detected = String(output?.format || '').toLowerCase();
    const format = detected === 'gastware' || detected === 'flatpay' ? detected : 'unbekannt';
    const reportDate = parseReportDateFromText(output?.period_end)
        || parseReportDateFromText(output?.report_date)
        || parseReportDateFromText(output?.period_start)
        || parseReportDateFromText(fileName);

    return { format, items, reportDate };
}

/** Wie viele Positionen hängen über die Artikelnummer am Artikelstamm? */
export function matchArticleNumbers(items, articleIndex) {
    let matched = 0;
    for (const it of items || []) {
        const no = String(it.article_number || '').trim();
        if (no && articleIndex?.byNumber?.has(no)) matched++;
    }
    return { matched, unmatched: (items || []).length - matched };
}

export const monthOf = (iso) => String(iso || '').slice(0, 7);

export function monthLabel(iso) {
    const s = String(iso || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '—';
    return new Date(`${s}T00:00:00`).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
}

export function dateLabel(iso) {
    const s = String(iso || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '—';
    return new Date(`${s}T00:00:00`).toLocaleDateString('de-DE');
}