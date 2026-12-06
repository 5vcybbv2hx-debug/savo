/**
 * rateHistory.js
 * Tagesgenauer Stundensatz: eine Gehaltsänderung gilt ab ihrem effective_date,
 * nicht rückwirkend für den ganzen Monat.
 *
 * history = SalaryHistory-Datensätze (nur lesen).
 * Fallback ohne passenden Eintrag: Employee.hourly_rate, sonst 16 €.
 */

const FALLBACK_RATE = 16;

const baseRate = (employee) => Number(employee?.hourly_rate) || FALLBACK_RATE;

const day = (value) => String(value || '').slice(0, 10);

export function getRateOnDate(employee, dateISO, history = []) {
    if (!employee?.id || !dateISO) return baseRate(employee);
    const target = day(dateISO);

    let latest = null;
    for (const entry of history || []) {
        if (entry?.employee_id !== employee.id || !entry.effective_date) continue;
        if (day(entry.effective_date) > target) continue;
        if (!latest || day(entry.effective_date) > day(latest.effective_date)) latest = entry;
    }

    if (!latest) return baseRate(employee);
    return Number(latest.new_hourly_rate) || baseRate(employee);
}

export function rateForEntry(employee, timeEntry, history = []) {
    return getRateOnDate(employee, timeEntry?.date, history);
}