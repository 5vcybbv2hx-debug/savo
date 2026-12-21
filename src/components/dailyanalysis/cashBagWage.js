import { round2 } from './cashBagDenoms';
import { bagLabelFor } from './cashBagBags';

/** Beutel und Mitarbeiter werden über den Namen verbunden (wie bei der Autoanlage). */
export const normLabel = (label) => (label || '').trim().toLowerCase();

/**
 * Tageslohn je Beutel als Vorschlag: Stunden aus TimeEntry × Lohnsatz
 * (EmployeePayroll über getRate, Fallback Employee.hourly_rate → 16 €).
 * Der Vorschlag ist nur eine Vorbelegung — der Betrag bleibt frei überschreibbar.
 */
export function buildWageSuggestions(worked, getRate, date) {
    const map = new Map();
    (worked || []).forEach((employee) => {
        const hours = Number(employee.day_hours) || 0;
        if (hours <= 0) return;
        const rate = Number(getRate?.(employee.id, date, employee)) || 0;
        if (rate <= 0) return;
        map.set(normLabel(bagLabelFor(employee)), {
            hours: round2(hours),
            rate: round2(rate),
            amount: round2(hours * rate),
        });
    });
    return map;
}