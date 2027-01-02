import { useQuery } from '@tanstack/react-query'
import { STALE } from '@/lib/queryUtils';
import { base44 } from '@/api/base44Client';
import { resolveEmployee } from '@/lib/employeeLink';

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
 * Eigener Mitarbeiterdatensatz — ausschließlich über den zentralen Helfer
 * (verknüpfte user_id, sonst Login-Adresse inkl. Selbstheilung).
 */
async function fetchOwnEmployee() {
    const user = await base44.auth.me();
    const { employee, linkState, persisted } = await resolveEmployee(user);
    return {
        employee: employee ? await withOwnRate(employee) : null,
        linkState,
        persisted,
    };
}

const employeeQueryOptions = () => ({
    queryKey: ['current-employee'],
    queryFn: fetchOwnEmployee,
    staleTime: STALE.SLOW,
    retry: 1,
});

/** Nur der Mitarbeiterdatensatz (oder null). */
export function useCurrentEmployee() {
    return useQuery({ ...employeeQueryOptions(), select: (data) => data.employee });
}

/** Zusätzlich der Stand der Verknüpfung: { employee, linkState, persisted }. */
export function useEmployeeLink() {
    return useQuery(employeeQueryOptions());
}