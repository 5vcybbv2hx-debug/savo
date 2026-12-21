import { base44 } from '@/api/base44Client';

/**
 * Autoanlage der Geldbeutel im Tagesabschluss.
 *
 * Ausnahmen (Stand 20.12.2026) — diese Personen bekommen nie einen Beutel.
 * Abgleich über Name + Kurzname als Teiltreffer in Kleinbuchstaben.
 * Neue Ausnahme: einfach einen weiteren Suchbegriff in die Liste schreiben.
 */
export const BAG_EXCLUDED_NAMES = [
    'johanna',      // Johanna Hugendubel — Büro
    'jasmin',       // Jasmin — Putzfrau (Kurzname von Jase Braun)
    'chiara',       // Chiara Glaser — abgemeldet
    'dennis',       // Dennis Friedrich — abgemeldet
    'nicola nega',  // Nicola Nega — abgemeldet
];

const asArray = (res) => (Array.isArray(res) ? res : (res?.items ?? []));

export const isBagExcluded = (employee) => {
    const haystack = `${employee?.name || ''} ${employee?.short_name || ''}`.toLowerCase();
    return BAG_EXCLUDED_NAMES.some((needle) => haystack.includes(needle));
};

export const bagLabelFor = (employee) => (employee?.short_name || employee?.name || '').trim();

const nextDay = (dateStr) => {
    const d = new Date(`${dateStr}T12:00:00`);
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
};

/**
 * Wer hat am Geschäftstag gearbeitet: Schicht, Zeit- oder Stempel-Eintrag.
 * Ausnahmen (Büro, Putzfrau, Abgemeldete) sind bereits aussortiert.
 */
export async function loadWorkedEmployees(date) {
    if (!date) return [];
    const next = nextDay(date);
    const [shifts, times, clocks, employees] = await Promise.all([
        base44.entities.Shift.filter({ date }, { sort: 'start_time', limit: 300 }),
        base44.entities.TimeEntry.filter({ date }, { sort: 'start_time', limit: 300 }),
        base44.entities.ClockEntry.filter(
            { clock_in: { $gte: `${date}T00:00:00.000Z`, $lt: `${next}T05:00:00.000Z` } },
            { sort: 'clock_in', limit: 300 }
        ),
        base44.entities.Employee.list({ limit: 500 }),
    ]);

    const workedIds = new Set();
    [...asArray(shifts), ...asArray(times), ...asArray(clocks)].forEach((row) => {
        if (row.employee_id) workedIds.add(row.employee_id);
    });

    // Stunden des Tages für den Lohn-Vorschlag im Beutel (TimeEntry.total_hours).
    const hoursById = new Map();
    asArray(times).forEach((row) => {
        if (!row.employee_id) return;
        hoursById.set(row.employee_id, (hoursById.get(row.employee_id) || 0) + (Number(row.total_hours) || 0));
    });

    return asArray(employees)
        .filter((emp) => workedIds.has(emp.id) && emp.is_active !== false && !isBagExcluded(emp))
        .sort((a, b) => bagLabelFor(a).localeCompare(bagLabelFor(b), 'de'))
        .map((emp) => ({ ...emp, day_hours: hoursById.get(emp.id) || 0 }));
}