/**
 * salesAnalysisRange.js — Zeiträume der Verkaufs-Analyse.
 *
 * Modi: Monat · Quartal · ganzes Jahr · frei (von–bis).
 * Vergleichszeitraum ist derselbe Zeitraum des Vorjahres — taggenau
 * (29.02. wird zu 28.02.). Ein laufender Zeitraum endet am letzten
 * abgeschlossenen Tag (gestern), damit der heutige Abend nicht als Lücke zählt.
 */
import { MONTH_NAMES, pad2 } from '@/lib/monthlyAnalysis';

const DAY_MS = 86400000;

export const isoOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseIso = (s) => new Date(`${s}T12:00:00`);
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const daysInMonth = (year, month1) => new Date(year, month1, 0).getDate();

export const RANGE_MODES = [
    { key: 'month', label: 'Monat' },
    { key: 'quarter', label: 'Quartal' },
    { key: 'year', label: 'Jahr' },
    { key: 'free', label: 'Frei' },
];

export function currentQuarterValue(now = new Date()) {
    return `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
}

export function defaultSelection(now = new Date()) {
    return {
        mode: 'month',
        month: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`,
        quarter: currentQuarterValue(now),
        year: String(now.getFullYear()),
        from: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`,
        to: isoOf(now),
    };
}

/** "01.11.–18.12.2026" bzw. mit beiden Jahren bei Jahreswechsel. */
export function rangeLabel({ from, to }) {
    const f = parseIso(from);
    const t = parseIso(to);
    const dm = (x) => `${pad2(x.getDate())}.${pad2(x.getMonth() + 1)}.`;
    if (from === to) return `${dm(f)}${f.getFullYear()}`;
    return f.getFullYear() === t.getFullYear()
        ? `${dm(f)}–${dm(t)}${t.getFullYear()}`
        : `${dm(f)}${f.getFullYear()} – ${dm(t)}${t.getFullYear()}`;
}

function monthRange(year, month1) {
    return {
        from: `${year}-${pad2(month1)}-01`,
        to: `${year}-${pad2(month1)}-${pad2(daysInMonth(year, month1))}`,
    };
}

function quarterRange(year, quarter) {
    const first = (quarter - 1) * 3 + 1;
    return {
        from: `${year}-${pad2(first)}-01`,
        to: `${year}-${pad2(first + 2)}-${pad2(daysInMonth(year, first + 2))}`,
    };
}

function selectionRange(selection) {
    if (selection.mode === 'quarter') {
        const [y, q] = String(selection.quarter).split('-Q');
        return quarterRange(Number(y), Number(q));
    }
    if (selection.mode === 'year') {
        const y = Number(selection.year);
        return { from: `${y}-01-01`, to: `${y}-12-31` };
    }
    const [y, m] = String(selection.month).split('-');
    return monthRange(Number(y), Number(m));
}

/** Gleicher Tag ein Jahr früher, Monatsende geklemmt (29.02. → 28.02.). */
function shiftYear(iso, delta = -1) {
    const d = parseIso(iso);
    const year = d.getFullYear() + delta;
    const month = d.getMonth();
    const day = Math.min(d.getDate(), daysInMonth(year, month + 1));
    return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

function labelOf(selection, current) {
    if (selection.mode === 'quarter') {
        const [y, q] = String(selection.quarter).split('-Q');
        return `Q${q} ${y}`;
    }
    if (selection.mode === 'year') return String(selection.year);
    if (selection.mode === 'month') {
        const [y, m] = String(selection.month).split('-');
        return `${MONTH_NAMES[Number(m) - 1]} ${y}`;
    }
    return rangeLabel(current);
}

function prevLabelOf(selection, previousYear) {
    if (selection.mode === 'quarter') {
        const [y, q] = String(selection.quarter).split('-Q');
        return `Q${q} ${Number(y) - 1}`;
    }
    if (selection.mode === 'year') return String(Number(selection.year) - 1);
    if (selection.mode === 'month') {
        const [y, m] = String(selection.month).split('-');
        return `${MONTH_NAMES[Number(m) - 1]} ${Number(y) - 1}`;
    }
    return rangeLabel(previousYear);
}

/**
 * @returns {{
 *   current: {from:string,to:string}, previousYear: {from:string,to:string},
 *   fetch: {from:string,to:string}, label: string, prevLabel: string,
 *   anchorMonth: string
 * }}
 */
export function buildRanges(selection, now = new Date()) {
    const yesterday = isoOf(addDays(now, -1));
    const today = isoOf(now);

    let current;
    if (selection.mode === 'free') {
        const from = selection.from && selection.from <= selection.to ? selection.from : selection.to;
        const to = selection.from && selection.from <= selection.to ? selection.to : selection.from;
        current = { from: from || today, to: to && to > today ? today : (to || today) };
        if (current.from > current.to) current.from = current.to;
    } else {
        current = { ...selectionRange(selection) };
        if (current.to > yesterday) current.to = yesterday > current.from ? yesterday : today;
    }

    const previousYear = { from: shiftYear(current.from), to: shiftYear(current.to) };
    const fetch = {
        from: previousYear.from < current.from ? previousYear.from : current.from,
        to: current.to,
    };

    return {
        current,
        previousYear,
        fetch,
        label: labelOf(selection, current),
        prevLabel: prevLabelOf(selection, previousYear),
        anchorMonth: current.to.slice(0, 7),
    };
}

/** Erste Tag eines Monats, n Monate vor dem übergebenen Schlüssel. */
export function monthKeyBack(key, months) {
    const [y, m] = key.split('-').map(Number);
    const d = new Date(y, m - 1 - months, 1);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export const monthKeyLabel = (key) => {
    const [y, m] = key.split('-').map(Number);
    return `${MONTH_NAMES[m - 1].slice(0, 3)} ${String(y).slice(2)}`;
};

export { DAY_MS };