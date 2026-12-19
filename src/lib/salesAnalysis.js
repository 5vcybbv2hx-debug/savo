/**
 * salesAnalysis.js — Kennzahlen der Verkaufs-Analyse (freier Zeitraum).
 *
 * Datenbasis ausschließlich echte Datensätze:
 *  · DailyRevenue → Umsatz (Bar + Karte + Gutschein/Extern), Zahlarten
 *  · TimeEntry    → Personalkosten (total_hours × Stundensatz)
 *  · Shift        → Öffnungstage (jeder Tag mit geplanter Schicht)
 *
 * Regeln:
 *  · Ein Tag ohne Tagesabschluss ist eine LÜCKE, keine 0 — er zählt nicht in
 *    Durchschnitte und nicht in die Wochentags-Ø-Werte.
 *  · Tage ohne Schicht und ohne Abschluss (z. B. Montag) sind geschlossen und
 *    tauchen gar nicht als Umsatztag auf.
 *  · Bewusst NICHT das Feld `revenue`: dort steckt bei Altdaten teils
 *    Eigenbedarf mit drin (gleiche Regel wie in der Monatsanalyse).
 */
import { WEEKDAY_ORDER, WEEKDAY_SHORT, pad2 } from '@/lib/monthlyAnalysis';

export {
    MUTED_GREY, SAVO_BLUE, STATUS_WARN, WEEKDAY_ORDER, WEEKDAY_SHORT,
    buildRateMap, delta, fmtEUR, fmtEUR2, fmtNum, fmtPct, weekdayIndex,
} from '@/lib/monthlyAnalysis';

export const PERIODS = [
    { key: '7', label: '7 Tage' },
    { key: '30', label: '30 Tage' },
    { key: '90', label: '90 Tage' },
    { key: 'month', label: 'Monat' },
];

const DAY_MS = 86400000;

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const isoOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * Aktueller Zeitraum + Vorperiode gleicher Länge.
 * Der Zeitraum endet am letzten abgeschlossenen Tag (gestern), damit der
 * laufende Abend nicht dauerhaft als Lücke erscheint.
 */
export function buildPeriods(periodKey, now = new Date()) {
    const end = addDays(startOfDay(now), -1);
    const start = periodKey === 'month'
        ? new Date(end.getFullYear(), end.getMonth(), 1)
        : addDays(end, -(Number(periodKey) - 1));

    const days = Math.round((end - start) / DAY_MS) + 1;
    const prevEnd = addDays(start, -1);
    const prevStart = addDays(prevEnd, -(days - 1));

    return {
        current: { from: isoOf(start), to: isoOf(end), days },
        previous: { from: isoOf(prevStart), to: isoOf(prevEnd), days },
        fetch: { from: isoOf(prevStart), to: isoOf(end) },
    };
}

/** "01.11.–18.12.2026" bzw. mit beiden Jahren bei Jahreswechsel. */
export function rangeLabel({ from, to }) {
    const f = new Date(`${from}T12:00:00`);
    const t = new Date(`${to}T12:00:00`);
    const dm = (x) => `${pad2(x.getDate())}.${pad2(x.getMonth() + 1)}.`;
    return f.getFullYear() === t.getFullYear()
        ? `${dm(f)}–${dm(t)}${t.getFullYear()}`
        : `${dm(f)}${f.getFullYear()} – ${dm(t)}${t.getFullYear()}`;
}

/** Relative Veränderung in Prozent — null, wenn die Vorperiode 0 war. */
export function relDelta(current, previous) {
    if (!previous) return null;
    return ((current - previous) / Math.abs(previous)) * 100;
}

/** Kurzformat für Achsen: 1.250 € → "1.250 €". */
export const fmtEURShort = (n) => `${Math.round(n || 0).toLocaleString('de-DE')} €`;

export function computePeriod({ from, to, revenues, timeEntries, shifts, rateMap }) {
    const revByDate = new Map();
    for (const r of revenues || []) {
        const d = (r.date || '').slice(0, 10);
        if (d >= from && d <= to) revByDate.set(d, r);
    }

    // Öffnungstage: Tage mit geplanter Schicht (storniert zählt nicht).
    const shiftDays = new Set();
    for (const s of shifts || []) {
        const d = (s.date || '').slice(0, 10);
        if (d < from || d > to || s.status === 'storniert') continue;
        shiftDays.add(d);
    }

    const laborByDate = new Map();
    for (const t of timeEntries || []) {
        const d = (t.date || '').slice(0, 10);
        if (d < from || d > to) continue;
        const hours = t.total_hours || 0;
        const rate = rateMap?.get(t.employee_id) || 16;
        laborByDate.set(d, (laborByDate.get(d) || 0) + hours * rate);
    }

    const rows = [];
    const endD = new Date(`${to}T12:00:00`);
    let cursor = new Date(`${from}T12:00:00`);
    while (cursor <= endD) {
        const iso = isoOf(cursor);
        const rev = revByDate.get(iso);
        const weekday = cursor.getDay();
        const cash = rev?.revenue_cash || 0;
        const card = rev?.revenue_ec || 0;
        const other = (rev?.revenue_voucher || 0) + (rev?.revenue_external || 0);

        rows.push({
            iso,
            weekday,
            day: `${pad2(cursor.getDate())}.${pad2(cursor.getMonth() + 1)}.`,
            label: `${WEEKDAY_SHORT[weekday]} ${pad2(cursor.getDate())}.${pad2(cursor.getMonth() + 1)}.`,
            hasClosing: !!rev,
            open: !!rev || shiftDays.has(iso),
            cash,
            card,
            other,
            total: rev ? cash + card + other : 0,
            laborCost: laborByDate.get(iso) || 0,
        });

        cursor = addDays(cursor, 1);
    }

    const closing = rows.filter((r) => r.hasClosing);
    const sumOf = (key) => closing.reduce((s, r) => s + (r[key] || 0), 0);

    const revenue = sumOf('total');
    const cash = sumOf('cash');
    const card = sumOf('card');
    const other = sumOf('other');
    const laborCost = [...laborByDate.values()].reduce((s, v) => s + v, 0);
    const openingDays = rows.filter((r) => r.open).length;
    const daysWithClosing = closing.length;

    const weekday = WEEKDAY_ORDER.map((i) => {
        const days = closing.filter((r) => r.weekday === i);
        const total = days.reduce((s, r) => s + r.total, 0);
        return {
            weekday: i,
            label: WEEKDAY_SHORT[i],
            total,
            days: days.length,
            avg: days.length ? total / days.length : 0,
        };
    });

    return {
        from,
        to,
        rows,
        closing,
        weekday,
        trend: rows
            .filter((r) => r.open)
            .map((r) => ({ label: r.label, total: r.hasClosing ? r.total : null })),
        revenue,
        cash,
        card,
        other,
        openingDays,
        daysWithClosing,
        gaps: openingDays - daysWithClosing,
        avgPerDay: daysWithClosing ? revenue / daysWithClosing : 0,
        cardShare: revenue ? (card / revenue) * 100 : 0,
        laborCost,
        laborQuote: revenue ? (laborCost / revenue) * 100 : 0,
        laborPerDay: daysWithClosing ? laborCost / daysWithClosing : 0,
        top: [...closing].sort((a, b) => b.total - a.total).slice(0, 5),
        weakest: [...closing].sort((a, b) => a.total - b.total).slice(0, 3),
    };
}