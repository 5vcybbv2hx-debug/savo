import { minijobLimit } from '@/lib/minijobLimits';

/** Stundensatz des Mitarbeiters; ohne hinterlegten Satz gilt 16 €. */
export function rateOf(employee) {
    return Number(employee?.hourly_rate) || 16;
}

/** Monatsgrenze für 'YYYY-MM' */
export function limitForMonth(month) {
    return minijobLimit(Number(String(month).slice(0, 4)));
}

/**
 * Verdienst im Monat: total_hours × Stundensatz.
 * total_hours enthält den Pausenabzug bereits — nie aus start_time/end_time nachrechnen.
 */
export function monthEarnings(entries, employee, month, rateOverride = null) {
    // Satz kommt zentral aus EmployeePayroll (rateOverride), sonst Employee/16 €.
    const rate = Number(rateOverride) > 0 ? Number(rateOverride) : rateOf(employee);
    const sum = (entries || [])
        .filter((entry) => entry?.date?.startsWith(month))
        .reduce((total, entry) => total + (Number(entry.total_hours) || 0) * rate, 0);
    return Math.round(sum * 100) / 100;
}

/** Auslastung gegen die Monatsgrenze */
export function usageOf(earnings, limit) {
    const ratio = limit > 0 ? earnings / limit : 0;
    return {
        ratio,
        rest: Math.round((limit - earnings) * 100) / 100,
        tone: ratio > 1 ? 'over' : ratio >= 0.9 ? 'warn' : 'ok',
    };
}