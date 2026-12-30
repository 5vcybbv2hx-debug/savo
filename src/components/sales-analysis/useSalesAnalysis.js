import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { fetchUntilDateCovered } from '@/lib/adaptiveFetch';
import { usePayroll } from '@/lib/payroll';
import { buildRateMap, computePeriod } from '@/lib/salesAnalysis';
import { buildRanges, monthKeyBack } from '@/lib/salesAnalysisRange';
import {
    aggregateArticles, articleMonthsOf, buildArticleIndex, buildMenuIndex,
    collectArticleSales, normalizeItemDate,
} from '@/lib/salesArticles';

const STATUS_MONTHS = 6;
const CACHE_5MIN = 5 * 60 * 1000;

/**
 * Lädt alles für den gewählten Zeitraum UND denselben Zeitraum des Vorjahres:
 * Tagesabschlüsse, Zeiten, Schichten, Bon-Summen (Bestellbericht),
 * Verkaufsberichte, Verkaufsübersichten und den Artikelstamm.
 */
export default function useSalesAnalysis(selection) {
    const ranges = useMemo(() => buildRanges(selection), [selection]);
    const { from, to } = ranges.fetch;
    const statusFrom = `${monthKeyBack(ranges.anchorMonth, STATUS_MONTHS - 1)}-01`;
    const lookbackFrom = statusFrom < from ? statusFrom : from;

    const revenueQuery = useQuery({
        queryKey: ['sales-analysis-revenue', from, to],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.DailyRevenue.list('-date', limit),
            from,
            to,
        ),
        staleTime: CACHE_5MIN,
    });

    const timeQuery = useQuery({
        queryKey: ['sales-analysis-time', from, to],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.TimeEntry.list('-date', limit),
            from,
            to,
        ),
        staleTime: CACHE_5MIN,
    });

    const shiftQuery = useQuery({
        queryKey: ['sales-analysis-shifts', from, to],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.Shift.list('-date', limit),
            from,
            to,
        ),
        staleTime: CACHE_5MIN,
    });

    // Bon-Summen: eigener Topf, eigene Quelle.
    const bonQuery = useQuery({
        queryKey: ['sales-analysis-bons', from, to],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.PosTagesumsatz.list('-business_date', limit),
            from,
            to,
            { getDate: (item) => String(item.business_date || '').slice(0, 10) },
        ),
        staleTime: CACHE_5MIN,
    });

    const reportQuery = useQuery({
        queryKey: ['sales-reports'],
        queryFn: () => base44.entities.SalesReport.list('-report_date', 500),
        staleTime: CACHE_5MIN,
    });

    const dataItemQuery = useQuery({
        queryKey: ['sales-data-items', lookbackFrom, to],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.SalesDataItem.list('-date', limit),
            lookbackFrom,
            to,
            { getDate: (item) => normalizeItemDate(item.date) },
        ),
        staleTime: CACHE_5MIN,
    });

    const articleQuery = useQuery({
        queryKey: ['articles', 'sales-analysis'],
        queryFn: () => base44.entities.Article.list('-name', 1000),
        staleTime: 10 * 60 * 1000,
    });

    // Karte + Rezepte: Abgleich der Berichtspositionen gegen Menüpunkte
    const menuQuery = useQuery({
        queryKey: ['menu-items', 'sales-analysis'],
        queryFn: () => base44.entities.MenuItem.list('-created_date', 500),
        staleTime: 10 * 60 * 1000,
    });

    const recipeQuery = useQuery({
        queryKey: ['recipes', 'sales-analysis'],
        queryFn: () => base44.entities.Recipe.list('-created_date', 500),
        staleTime: 10 * 60 * 1000,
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
        bonRows: bonQuery.data,
        rateMap,
    };

    const current = useMemo(
        () => computePeriod({ ...base, ...ranges.current }),
        [revenueQuery.data, timeQuery.data, shiftQuery.data, bonQuery.data, rateMap, ranges],
    );
    const previousYear = useMemo(
        () => computePeriod({ ...base, ...ranges.previousYear }),
        [revenueQuery.data, timeQuery.data, shiftQuery.data, bonQuery.data, rateMap, ranges],
    );

    const articleIndex = useMemo(() => buildArticleIndex(articleQuery.data), [articleQuery.data]);
    const menuIndex = useMemo(
        () => buildMenuIndex({ menuItems: menuQuery.data, recipes: recipeQuery.data }),
        [menuQuery.data, recipeQuery.data],
    );

    const currentArticles = useMemo(() => aggregateArticles(
        collectArticleSales({
            reports: reportQuery.data,
            dataItems: dataItemQuery.data,
            from: ranges.current.from,
            to: ranges.current.to,
        }).rows,
        articleIndex,
        menuIndex,
    ), [reportQuery.data, dataItemQuery.data, articleIndex, menuIndex, ranges]);

    const previousArticles = useMemo(() => aggregateArticles(
        collectArticleSales({
            reports: reportQuery.data,
            dataItems: dataItemQuery.data,
            from: ranges.previousYear.from,
            to: ranges.previousYear.to,
        }).rows,
        articleIndex,
        menuIndex,
    ), [reportQuery.data, dataItemQuery.data, articleIndex, menuIndex, ranges]);

    // Datenlage: welche der letzten sechs Monate haben Bons, welche Artikelmengen?
    const dataStatus = useMemo(() => {
        const bonMonths = new Set(
            (bonQuery.data || []).map((b) => String(b.business_date || '').slice(0, 7)).filter(Boolean),
        );
        const articleMonths = articleMonthsOf({
            reports: reportQuery.data,
            dataItems: dataItemQuery.data,
        });
        return Array.from({ length: STATUS_MONTHS }, (_, i) => {
            const key = monthKeyBack(ranges.anchorMonth, STATUS_MONTHS - 1 - i);
            return {
                key,
                hasBons: bonMonths.has(key),
                hasArticles: articleMonths.has(key),
            };
        });
    }, [bonQuery.data, reportQuery.data, dataItemQuery.data, ranges]);

    return {
        current,
        previousYear,
        currentArticles,
        previousArticles,
        ranges,
        dataStatus,
        isLoading: revenueQuery.isLoading || timeQuery.isLoading || shiftQuery.isLoading
            || employeeQuery.isLoading || reportQuery.isLoading || dataItemQuery.isLoading,
        // Berichte/Übersichten absichtlich nicht hier: fehlt der Zugriff, zeigt
        // die Artikel-Karte ihren ehrlichen Leerzustand statt die ganze Seite zu kippen.
        error: revenueQuery.error || timeQuery.error || shiftQuery.error || employeeQuery.error,
    };
}