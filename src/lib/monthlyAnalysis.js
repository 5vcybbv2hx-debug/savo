/**
 * monthlyAnalysis.js — Kennzahlen der Monatsanalyse.
 *
 * Umsatz je Tag = Bar + Karte + Sonstiges. Bewusst NICHT das Feld `revenue`:
 * bei Altdaten steckt dort teilweise Eigenbedarf mit drin.
 *
 * Personal: TimeEntry.total_hours (der Pausenabzug ist dort bereits enthalten)
 * × Employee.hourly_rate (Fallback 16 €). start_time/end_time werden nie
 * neu verrechnet.
 */

export const SAVO_BLUE = '#0099db';
export const SAVO_INK = '#010811';
export const MUTED_GREY = '#8a9aa5';
export const STATUS_WARN = '#E2A03F';

export const MONTH_NAMES = [
    'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli',
    'August', 'September', 'Oktober', 'November', 'Dezember',
];
export const WEEKDAY_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const pad2 = (n) => String(n).padStart(2, '0');

export const monthKeyOf = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;

export function shiftMonthKey(key, delta) {
    const [y, m] = key.split('-').map(Number);
    return monthKeyOf(new Date(y, m - 1 + delta, 1));
}

export function monthRange(key) {
    const [y, m] = key.split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    return { from: `${key}-01`, to: `${key}-${pad2(days)}`, days };
}

export function monthLabel(key) {
    const [y, m] = key.split('-').map(Number);
    return `${MONTH_NAMES[m - 1]} ${y}`;
}

export const weekdayIndex = (iso) => new Date(`${iso}T12:00:00`).getDay();

export const revenueTotal = (r) =>
    (r?.revenue_cash || 0) + (r?.revenue_ec || 0) + (r?.revenue_other || 0);

export function buildRateMap(employees, payrollMap = null) {
    const map = new Map();
    for (const e of employees || []) {
        // Satz zentral aus EmployeePayroll, Employee.hourly_rate → 16 € nur als Fallback.
        const fromPayroll = Number(payrollMap?.get?.(e.id)?.hourly_rate);
        map.set(e.id, fromPayroll > 0 ? fromPayroll : (e.hourly_rate || 16));
    }
    return map;
}

/** Tageszeilen + Monatssummen für einen Monat. */
export function computeMonth(key, revenues, timeEntries, rateMap) {
    const { from, to, days } = monthRange(key);

    const revByDate = new Map();
    for (const r of revenues || []) {
        const d = (r.date || '').slice(0, 10);
        if (d >= from && d <= to) revByDate.set(d, r);
    }

    const laborByDate = new Map();
    for (const t of timeEntries || []) {
        const d = (t.date || '').slice(0, 10);
        if (d < from || d > to) continue;
        const hours = t.total_hours || 0;
        const rate = rateMap.get(t.employee_id) || 16;
        const cur = laborByDate.get(d) || { hours: 0, cost: 0 };
        cur.hours += hours;
        cur.cost += hours * rate;
        laborByDate.set(d, cur);
    }

    const chart = [];
    const rows = [];
    for (let i = 1; i <= days; i++) {
        const iso = `${key}-${pad2(i)}`;
        const rev = revByDate.get(iso);
        const labor = laborByDate.get(iso) || { hours: 0, cost: 0 };
        const weekday = weekdayIndex(iso);
        const total = rev ? revenueTotal(rev) : 0;

        chart.push({
            iso,
            day: pad2(i),
            label: `${WEEKDAY_SHORT[weekday]} ${pad2(i)}.`,
            weekday,
            total,
            open: !!rev,
        });

        if (rev) {
            rows.push({
                iso,
                day: pad2(i),
                weekday,
                cash: rev.revenue_cash || 0,
                card: rev.revenue_ec || 0,
                other: rev.revenue_other || 0,
                total,
                hours: labor.hours,
                laborCost: labor.cost,
                quote: total > 0 ? (labor.cost / total) * 100 : 0,
            });
        }
    }

    const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
    const revenue = sum('total');
    const card = sum('card');
    const openingDays = rows.length;

    // Personal zählt für den GANZEN Monat — auch Stunden an Tagen ohne Umsatz
    // (Vorbereitung, Putzmontag). Deshalb aus der Tages-Map, nicht aus rows.
    let laborHours = 0;
    let laborCost = 0;
    for (const v of laborByDate.values()) {
        laborHours += v.hours;
        laborCost += v.cost;
    }

    return {
        key,
        rows,
        chart,
        revenue,
        cash: sum('cash'),
        card,
        other: sum('other'),
        openingDays,
        avgPerDay: openingDays ? revenue / openingDays : 0,
        cardShare: revenue ? (card / revenue) * 100 : 0,
        laborCost,
        laborHours,
        laborQuote: revenue ? (laborCost / revenue) * 100 : 0,
    };
}

/** Umsatz je Wochentag (Mo → So) inkl. Anteil am Monatsumsatz. */
export function weekdaySummary(rows) {
    const acc = Array.from({ length: 7 }, (_, i) => ({
        weekday: i, label: WEEKDAY_SHORT[i], total: 0, days: 0,
    }));
    for (const r of rows) {
        acc[r.weekday].total += r.total;
        acc[r.weekday].days += 1;
    }
    const total = acc.reduce((s, a) => s + a.total, 0);
    return WEEKDAY_ORDER.map((i) => ({
        ...acc[i],
        share: total ? (acc[i].total / total) * 100 : 0,
        avg: acc[i].days ? acc[i].total / acc[i].days : 0,
    }));
}

export const fmtEUR = (n) => (n ?? 0).toLocaleString('de-DE', {
    style: 'currency', currency: 'EUR', maximumFractionDigits: 0,
});
export const fmtEUR2 = (n) => (n ?? 0).toLocaleString('de-DE', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2,
});
export const fmtPct = (n, digits = 1) => `${(n ?? 0).toLocaleString('de-DE', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
})} %`;
export const fmtNum = (n, digits = 1) => (n ?? 0).toLocaleString('de-DE', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
});

/** Delta absolut + relativ (relativ = null, wenn der Vormonat 0 war). */
export function delta(current, previous) {
    const abs = (current || 0) - (previous || 0);
    const rel = previous ? (abs / Math.abs(previous)) * 100 : null;
    return { abs, rel };
}