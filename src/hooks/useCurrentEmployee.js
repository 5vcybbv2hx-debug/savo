import { useQuery } from '@tanstack/react-query'
import { STALE } from '@/lib/queryUtils';
import { base44 } from '@/api/base44Client';

/**
 * Der Stundensatz ist feldweise nur für Ersteller und Admins lesbar. Mitarbeiter
 * holen den eigenen Satz deshalb serverseitig, damit die Verdienst-Anzeige
 * (Stempeluhr, Zeiterfassung) den tatsächlichen Betrag zeigt.
 */
async function withOwnRate(employee) {
    if (!employee || employee.hourly_rate != null) return employee;
    try {
        const res = await base44.functions.invoke('getMyHourlyRate', {});
        const rate = res?.data?.hourly_rate;
        return rate != null ? { ...employee, hourly_rate: rate } : employee;
    } catch {
        return employee;
    }
}

/**
 * Returns the Employee entity record for the currently logged-in user.
 * Normalizes email (lowercase + trim) to avoid mismatch due to casing or whitespace.
 */
export function useCurrentEmployee() {
    return useQuery({
        queryKey: ['current-employee'],
        queryFn: async () => {
            // Eigene Akte serverseitig laden: enthält auch feldweise geschützte
            // Angaben (Stundensatz, Kontakt, Kalender-Token) — aber nur die eigene Person.
            try {
                const res = await base44.functions.invoke('getMyEmployeeRecord', {});
                const own = res?.data?.employee ?? null;
                // Eigener Satz kommt aus EmployeePayroll — im Mitarbeitersatz selbst
                // steht er nicht mehr, deshalb immer nachziehen.
                if (own) return await withOwnRate(own);
            } catch { /* Fallback unten */ }

            const user = await base44.auth.me();
            const normalizedEmail = (user.email || '').toLowerCase().trim();

            // Primary: exact match (case-insensitive via normalization)
            const employees = await base44.entities.Employee.filter({
                email: normalizedEmail,
                is_active: true
            });
            if (employees[0]) return await withOwnRate(employees[0]);

            // Fallback: load all active employees and do a loose match
            // (handles cases where stored email has trailing spaces or different casing)
            const all = await base44.entities.Employee.filter({ is_active: true }, 'name', 200);
            const found = all.find(e => (e.email || '').toLowerCase().trim() === normalizedEmail) || null;
            return found ? await withOwnRate(found) : null;
        },
        staleTime: STALE.SLOW,
        retry: 1,
    });
}