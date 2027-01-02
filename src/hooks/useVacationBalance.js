import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { STALE } from '@/lib/queryUtils';
import { computeVacationBalance, loadOpeningHours } from '@/lib/vacationBalance';

const toArray = (page) => page?.items ?? (Array.isArray(page) ? page : []);

/**
 * Ein gemeinsamer, gecachter Datenstand für alle Urlaubsberechnungen.
 * Ansprüche sind nur für Manager lesbar; für den eigenen Mitarbeiter kommen sie
 * zusätzlich über getMyEmployeeRecord (gleicher Weg wie in vacationBalance.js).
 */
async function loadVacationDataset() {
    const [employeePage, requestPage, entitlementPage, openingHours] = await Promise.all([
        base44.entities.Employee.list({ limit: 500 }).catch(() => []),
        base44.entities.VacationRequest.list('-created_date', 1000).catch(() => []),
        base44.entities.VacationEntitlement.list('-created_date', 500).catch(() => []),
        loadOpeningHours(),
    ]);

    const employees = toArray(employeePage);
    const requests = toArray(requestPage);
    const entitlements = [...toArray(entitlementPage)];

    if (entitlements.length === 0) {
        try {
            const res = await base44.functions.invoke('getMyEmployeeRecord', {});
            (res?.data?.vacation_entitlements ?? []).forEach((row) => {
                if (row?.id && !entitlements.some((e) => e.id === row.id)) entitlements.push(row);
            });
        } catch (_) { /* eigener Anspruch nicht lesbar */ }
    }

    return { employees, requests, entitlements, openingHours };
}

export function useVacationDataset() {
    return useQuery({
        queryKey: ['vacation-dataset'],
        queryFn: loadVacationDataset,
        staleTime: STALE.MEDIUM,
        gcTime: 15 * 60_000,
    });
}

/** Saldo eines Mitarbeiters aus einem geladenen Datenstand (rein, ohne API). */
export function balanceFromDataset(dataset, employeeId, year) {
    if (!dataset || !employeeId) return null;
    const employee = dataset.employees.find((e) => e.id === employeeId) || null;
    const balance = computeVacationBalance({
        employeeId,
        employee,
        requests: dataset.requests,
        entitlements: dataset.entitlements,
        year,
        openingHours: dataset.openingHours,
    });
    const raw = employee?.vacation_days_per_year;
    const hasEmployeeValue = raw !== null && raw !== undefined && raw !== '' && Number(raw) !== 0;
    return { ...balance, missingEntitlement: !balance.hasEntitlement && !hasEmployeeValue };
}

/** Urlaubskonto eines Mitarbeiters für ein Jahr. */
export function useVacationBalance(employeeId, year) {
    const { data, isLoading } = useVacationDataset();
    const balance = balanceFromDataset(data, employeeId, year);
    return {
        entitlement: balance?.entitlement ?? null,
        carryover: balance?.carryover ?? null,
        total: balance?.total ?? null,
        used: balance?.used ?? null,
        available: balance?.available ?? null,
        missingEntitlement: balance?.missingEntitlement ?? false,
        isLoading: isLoading || !balance,
        balance,
    };
}
