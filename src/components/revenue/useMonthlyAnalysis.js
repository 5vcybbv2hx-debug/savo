import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { fetchUntilDateCovered } from '@/lib/adaptiveFetch';
import {
    buildRateMap, computeMonth, monthRange, shiftMonthKey,
} from '@/lib/monthlyAnalysis';
import { usePayroll } from '@/lib/payroll';

/**
 * Lädt DailyRevenue + TimeEntry für den gewählten Monat UND den Vormonat
 * (Vergleich) sowie die Stundensätze. Alle Datumsbereichs-Queries laufen
 * über fetchUntilDateCovered — kein initialData, keine festen Limits.
 */
export default function useMonthlyAnalysis(monthKey) {
    const previousKey = shiftMonthKey(monthKey, -1);
    const from = monthRange(previousKey).from;
    const to = monthRange(monthKey).to;

    const revenueQuery = useQuery({
        queryKey: ['monthly-analysis-revenue', monthKey],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.DailyRevenue.list('-date', limit),
            from,
            to,
        ),
        staleTime: 5 * 60 * 1000,
    });

    const timeQuery = useQuery({
        queryKey: ['monthly-analysis-time', monthKey],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.TimeEntry.list('-date', limit),
            from,
            to,
        ),
        staleTime: 5 * 60 * 1000,
    });

    const employeeQuery = useQuery({
        queryKey: ['employees'],
        queryFn: () => base44.entities.Employee.list('-created_date', 500),
        staleTime: 10 * 60 * 1000,
    });

    const { payrollMap } = usePayroll();
    const rateMap = useMemo(() => buildRateMap(employeeQuery.data, payrollMap), [employeeQuery.data, payrollMap]);

    const current = useMemo(
        () => computeMonth(monthKey, revenueQuery.data, timeQuery.data, rateMap),
        [monthKey, revenueQuery.data, timeQuery.data, rateMap],
    );
    const previous = useMemo(
        () => computeMonth(previousKey, revenueQuery.data, timeQuery.data, rateMap),
        [previousKey, revenueQuery.data, timeQuery.data, rateMap],
    );

    return {
        current,
        previous,
        previousKey,
        isLoading: revenueQuery.isLoading || timeQuery.isLoading || employeeQuery.isLoading,
        error: revenueQuery.error || timeQuery.error || employeeQuery.error,
    };
}