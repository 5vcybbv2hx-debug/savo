/**
 * payroll.js — zentrale Lohnsatz-Quelle.
 *
 * Basis ist EmployeePayroll (ein Satz pro Mitarbeiter). Employee.hourly_rate
 * bleibt vorerst gefüllt und dient nur noch als Fallback — erst danach greift
 * 16 €. Der tagesgenaue Verlauf (SalaryHistory) bleibt unverändert: eine
 * Änderung gilt ab ihrem effective_date.
 */
import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { usePermissions } from '@/components/auth/usePermissions';
import { getRateOnDate } from '@/lib/rateHistory';

export const PAYROLL_FALLBACK_RATE = 16;
export const PAYROLL_QUERY_KEY = 'payroll-all';

/**
 * Lädt alle EmployeePayroll-Sätze einmal (Cache-Key 'payroll-all') und stellt
 * getPayroll / getBaseRate / getRate / hasRate für Listen und Einzelwerte bereit.
 */
export function usePayroll() {
    const permissions = usePermissions();
    const canSeePayroll = permissions.isAdmin || !!permissions.canEditEmployees;
    const ready = !permissions.isLoading;

    // Löhne bleiben RLS-geschützt: gelesen wird ausschließlich über die Function.
    const { data: payrollRows = [], isLoading } = useQuery({
        queryKey: [PAYROLL_QUERY_KEY],
        queryFn: async () => {
            const res = await base44.functions.invoke('employeePayroll', { action: 'list' });
            return res?.data?.rows || [];
        },
        enabled: ready && canSeePayroll,
        staleTime: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    // Nur für den Fallback auf Employee.hourly_rate — eigener Cache-Key, damit
    // die Seiten-Caches (['employees']) unangetastet bleiben.
    const { data: employees = [] } = useQuery({
        queryKey: ['payroll-employees'],
        queryFn: () => base44.entities.Employee.filter({ is_active: true }, 'name', 500),
        enabled: ready,
        staleTime: 10 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    const { data: salaryHistory = [] } = useQuery({
        queryKey: ['salary-history'],
        queryFn: () => base44.entities.SalaryHistory.list('-effective_date', 500),
        enabled: ready && permissions.isAdmin,
        staleTime: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    const payrollMap = useMemo(
        () => new Map(payrollRows.map(row => [row.employee_id, row])),
        [payrollRows]
    );
    const employeeMap = useMemo(
        () => new Map(employees.map(employee => [employee.id, employee])),
        [employees]
    );

    const getPayroll = useCallback(
        (employeeId) => (employeeId ? payrollMap.get(employeeId) || null : null),
        [payrollMap]
    );

    // Satz ohne Datumsbezug: EmployeePayroll → Employee.hourly_rate → 16 €.
    const getBaseRate = useCallback((employeeId, employee) => {
        const fromPayroll = Number(getPayroll(employeeId)?.hourly_rate);
        if (fromPayroll > 0) return fromPayroll;
        const fromEmployee = Number((employee || employeeMap.get(employeeId))?.hourly_rate);
        if (fromEmployee > 0) return fromEmployee;
        return PAYROLL_FALLBACK_RATE;
    }, [getPayroll, employeeMap]);

    // Ist überhaupt ein Satz hinterlegt? (Für „Lohnsatz fehlt" statt stiller 16 €.)
    const hasRate = useCallback((employeeId, employee) => {
        if (Number(getPayroll(employeeId)?.hourly_rate) > 0) return true;
        return Number((employee || employeeMap.get(employeeId))?.hourly_rate) > 0;
    }, [getPayroll, employeeMap]);

    // Tagesgenau: Basis aus EmployeePayroll, Verlauf aus SalaryHistory.
    const getRate = useCallback((employeeId, date, employee) => (
        getRateOnDate({ id: employeeId, hourly_rate: getBaseRate(employeeId, employee) }, date, salaryHistory)
    ), [getBaseRate, salaryHistory]);

    // Selbstprüfung: aktive Mitarbeiter ohne EmployeePayroll-Satz.
    const missingPayrollIds = useMemo(() => {
        if (!canSeePayroll || isLoading) return [];
        return employees.filter(employee => !payrollMap.has(employee.id)).map(employee => employee.id);
    }, [canSeePayroll, isLoading, employees, payrollMap]);

    return {
        payrollMap,
        employees: employeeMap,
        getPayroll,
        getBaseRate,
        getRate,
        hasRate,
        missingPayrollIds,
        isLoading,
    };
}