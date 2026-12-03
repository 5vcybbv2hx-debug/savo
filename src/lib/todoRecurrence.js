import { addDays, addMonths, addWeeks, format, parseISO, setDate, getDaysInMonth } from 'date-fns';

/** Rhythmus-Auswahl im Aufgaben-Formular */
export const RECURRENCE_OPTIONS = [
    { value: 'keine',           label: 'Einmalig' },
    { value: 'wöchentlich',     label: 'Wöchentlich' },
    { value: 'zweiwöchentlich', label: 'Alle zwei Wochen' },
    { value: 'monatlich',       label: 'Monatlich' },
];

export const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

export const VISIBILITY_OPTIONS = [
    { value: 'alle',       label: 'Alle' },
    { value: 'zugewiesen', label: 'Nur Zugewiesene' },
    { value: 'manager',    label: 'Nur Manager' },
];

export const isRecurring = (todo) => !!todo?.recurrence && todo.recurrence !== 'keine';

/** Nächstes Datum (yyyy-MM-dd) für einen Wochentag, strikt nach `from`. */
function nextWeekdayAfter(weekday, from) {
    const target = WEEKDAYS.indexOf(weekday);
    if (target < 0) return null;
    const base = new Date(from);
    base.setHours(12, 0, 0, 0);
    const current = (base.getDay() + 6) % 7; // 0 = Montag
    let diff = (target - current + 7) % 7;
    if (diff === 0) diff = 7;
    return addDays(base, diff);
}

/**
 * Nächster Termin einer wiederkehrenden Aufgabe.
 * wöchentlich +7 Tage · zweiwöchentlich +14 Tage · monatlich +1 Monat
 * (jeweils auf Wochentag bzw. Monatstag ausgerichtet, falls gesetzt).
 */
export function computeNextDue(todo, from = new Date()) {
    if (!isRecurring(todo)) return null;
    const start = from instanceof Date ? from : parseISO(from);

    if (todo.recurrence === 'wöchentlich') {
        const next = todo.recurrence_weekday
            ? nextWeekdayAfter(todo.recurrence_weekday, start)
            : addWeeks(start, 1);
        return format(next, 'yyyy-MM-dd');
    }
    if (todo.recurrence === 'zweiwöchentlich') {
        const base = addWeeks(start, 1);
        const next = todo.recurrence_weekday
            ? nextWeekdayAfter(todo.recurrence_weekday, base)
            : addWeeks(start, 2);
        return format(next, 'yyyy-MM-dd');
    }
    if (todo.recurrence === 'monatlich') {
        let next = addMonths(start, 1);
        const day = Number(todo.recurrence_day);
        if (day >= 1 && day <= 31) {
            next = setDate(next, Math.min(day, getDaysInMonth(next)));
        }
        return format(next, 'yyyy-MM-dd');
    }
    return null;
}

/**
 * Wiederkehrende Aufgaben sind nur ab ihrem nächsten Termin sichtbar.
 * Kein Verfall, keine Mahnung — die Aufgabe bleibt offen und taucht wieder auf.
 */
export function isDueToday(todo, todayStr) {
    if (!isRecurring(todo)) return true;
    if (todo.status === 'erledigt') return true;
    if (!todo.next_due) return true;
    return todo.next_due <= todayStr;
}

/** Stundensatz einer Zuverdienst-Aufgabe: Aufgabe → Mitarbeiter → 16 €. */
export function hourlyRateOf(todo, employee) {
    if (todo?.stundensatz > 0) return todo.stundensatz;
    if (employee?.hourly_rate > 0) return employee.hourly_rate;
    return 16;
}

export function formatEuro(value) {
    return (Number(value) || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}

export function formatDuration(minutes) {
    const m = Math.max(0, Math.round(Number(minutes) || 0));
    const h = Math.floor(m / 60);
    return h > 0 ? `${h} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
}