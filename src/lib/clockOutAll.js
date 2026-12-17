import { differenceInMinutes, format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { calcTotalBreakMinutes, calcLegalBreak } from '@/lib/timeTrackingHelpers';
import { cleanEmployeeName, employeeNameOf } from '@/lib/employeeName';

/**
 * Stempelt alle laufenden Einträge (status 'clocked_in') aus — gemeinsam für
 * Zeiterfassung und Heute-Seite.
 *
 * Pausen wie beim Einzel-Ausstempeln: tatsächliche Pausen, mindestens der
 * gesetzliche Anteil (calcLegalBreak). Je Person entsteht ein TimeEntry mit
 * status 'eingereicht'. Fehler werden pro Person gesammelt, nicht abgebrochen.
 *
 * @returns {Promise<{payout: Array, errors: Array, successCount: number}>}
 */
export async function clockOutAll({ entries = [], employees = [], rateFor = null }) {
    const active = entries.filter(e => e.status === 'clocked_in' && e.clock_in);
    const clockOutTime = new Date();
    const today = format(clockOutTime, 'yyyy-MM-dd');
    const errors = [];
    let successCount = 0;

    await Promise.all(active.map(async (entry) => {
        const employee = employees.find(e => e.id === entry.employee_id);
        const name = employeeNameOf(employee) || cleanEmployeeName(entry.employee_name) || 'Unbekannt';
        try {
            const totalMinutes = differenceInMinutes(clockOutTime, new Date(entry.clock_in));
            const breakMinutes = Math.max(calcTotalBreakMinutes(entry.breaks), calcLegalBreak(totalMinutes));
            const workedMinutes = totalMinutes - breakMinutes;
            const workedHours = (workedMinutes / 60).toFixed(2);

            await base44.entities.ClockEntry.update(entry.id, {
                clock_out: clockOutTime.toISOString(),
                status: 'clocked_out',
                break_minutes: breakMinutes,
                breaks: entry.breaks,
            });
            await base44.entities.TimeEntry.create({
                employee_id: entry.employee_id,
                employee_name: name,
                date: today,
                start_time: format(new Date(entry.clock_in), 'HH:mm'),
                end_time: format(clockOutTime, 'HH:mm'),
                break_minutes: breakMinutes,
                total_hours: parseFloat(workedHours),
                status: 'eingereicht',
            });
            successCount += 1;
        } catch (err) {
            errors.push({ name, message: err?.message || 'Unbekannter Fehler' });
        }
    }));

    // Auszahlungs-Übersicht über ALLE heutigen TimeEntries — nicht nur die gerade
    // ausgestempelten, damit schon früher ausgestempelte Personen mit aufgeführt sind.
    const todaysEntries = await base44.entities.TimeEntry.filter({ date: today }, '-created_date', 200);
    const byEmployee = {};
    todaysEntries.forEach(te => {
        const employee = employees.find(e => e.id === te.employee_id);
        const key = te.employee_id || te.employee_name;
        if (!byEmployee[key]) {
            byEmployee[key] = {
                name: te.employee_name || employee?.name || 'Unbekannt',
                // Satz aus EmployeePayroll (rateFor), sonst Employee.hourly_rate
                hourlyRate: typeof rateFor === 'function' ? (rateFor(employee) || null) : (employee?.hourly_rate || null),
                hours: 0,
            };
        }
        // Pause max. 45 Min mitbezahlt → bezahlte Stunden = total_hours + min(break_minutes,45)/60
        byEmployee[key].hours += (te.total_hours || 0) + (Math.min(te.break_minutes || 0, 45) / 60);
    });

    const payout = Object.values(byEmployee).map(e => ({
        name: e.name,
        workedHours: e.hours.toFixed(2),
        hourlyRate: e.hourlyRate,
        earned: e.hourlyRate ? (e.hours * e.hourlyRate).toFixed(2) : null,
    }));

    return { payout, errors, successCount };
}