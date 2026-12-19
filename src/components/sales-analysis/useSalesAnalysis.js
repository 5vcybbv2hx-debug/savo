import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { fetchUntilDateCovered } from '@/lib/adaptiveFetch';
import { usePayroll } from '@/lib/payroll';
import { buildPeriods, buildRateMap, computePeriod } from '@/lib/salesAnalysis';

/**
 * Lädt DailyRevenue, TimeEntry und Shift für den gewählten Zeitraum UND die
 * Vorperiode (Vergleich) sowie die Stundensätze. Datumsbereichs-Queries laufen
 * über fetchUntilDateCovered — kein festes Limit, keine initialData.
 */
export default function useSalesAnalysis(periodKey) {
    const ranges = useMemo(() => buildPeriods(periodKey), [periodKey]);
    const { from, to } = ranges.fetch;

    const revenueQuery = useQuery({
        queryKey: ['sales-analysis-revenue', from, to],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.DailyRevenue.list('-date', limit),
            from,
            to,
        ),
        staleTime: 5 * 60 * 1000,
    });

    const timeQuery = useQuery({
        queryKey: ['sales-analysis-time', from, to],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.TimeEntry.list('-date', limit),
            from,
            to,
        ),
        staleTime: 5 * 60 * 1000,
    });

    const shiftQuery = useQuery({
        queryKey: ['sales-analysis-shifts', from, to],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.Shift.list('-date', limit),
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
    const rateMap = useMemo(
        () => buildRateMap(employeeQuery.data, payrollMap),
        [employeeQuery.data, payrollMap],
    );

    const base = {
        revenues: revenueQuery.data,
        timeEntries: timeQuery.data,
        shifts: shiftQuery.data,
        rateMap,
    };

    const current = useMemo(
        () => computePeriod({ ...base, ...ranges.current }),
        [revenueQuery.data, timeQuery.data, shiftQuery.data, rateMap, ranges],
    );
    const previous = useMemo(
        () => computePeriod({ ...base, ...ranges.previous }),
        [revenueQuery.data, timeQuery.data, shiftQuery.data, rateMap, ranges],
    );

    return {
        current,
        previous,
        ranges,
        isLoading: revenueQuery.isLoading || timeQuery.isLoading || shiftQuery.isLoading || employeeQuery.isLoading,
        error: revenueQuery.error || timeQuery.error || shiftQuery.error || employeeQuery.error,
    };
}