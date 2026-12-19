/**
 * Verkaufs-Analyse — Zeitraum-Auswertung für Manager.
 * Datenbasis: DailyRevenue (Umsatz, Zahlarten), TimeEntry (Personalkosten),
 * Shift (Öffnungstage). Keine Schätzungen, keine Platzhalter.
 */
import React, { useState } from 'react';
import { AlertTriangle, TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/card';
import useSalesAnalysis from '@/components/sales-analysis/useSalesAnalysis';
import PeriodSwitch from '@/components/sales-analysis/PeriodSwitch';
import SalesKpiGrid from '@/components/sales-analysis/SalesKpiGrid';
import RevenueTrendCard from '@/components/sales-analysis/RevenueTrendCard';
import WeekdayProfileCard from '@/components/sales-analysis/WeekdayProfileCard';
import PaymentSplitCard from '@/components/sales-analysis/PaymentSplitCard';
import TopDaysCard from '@/components/sales-analysis/TopDaysCard';
import ArticlesEmptyCard from '@/components/sales-analysis/ArticlesEmptyCard';
import { rangeLabel } from '@/lib/salesAnalysis';

function Skeleton() {
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                    <Card key={i} className="p-3.5">
                        <div className="h-2.5 w-20 rounded bg-surface animate-pulse" />
                        <div className="h-5 w-24 rounded bg-surface animate-pulse mt-3" />
                        <div className="h-2 w-14 rounded bg-surface animate-pulse mt-2.5" />
                    </Card>
                ))}
            </div>
            <Card className="p-4">
                <div className="h-56 rounded-xl bg-surface animate-pulse" />
            </Card>
        </div>
    );
}

export default function SalesAnalysis() {
    const [periodKey, setPeriodKey] = useState('30');
    const { current, previous, ranges, isLoading, error } = useSalesAnalysis(periodKey);

    const hasData = current.openingDays > 0 || current.daysWithClosing > 0;

    return (
        <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-4">
            <div className="page-header">
                <div>
                    <h1 className="page-title flex items-center gap-2">
                        <TrendingUp className="w-5 h-5 text-primary" />
                        Verkaufs-Analyse
                    </h1>
                    <p className="page-subtitle">
                        {rangeLabel(ranges.current)} · Vergleich zu {rangeLabel(ranges.previous)}
                    </p>
                </div>
            </div>

            <PeriodSwitch value={periodKey} onChange={setPeriodKey} />

            {error && (
                <Card className="p-4 border-destructive/40">
                    <div className="flex items-center gap-2 text-destructive mb-1">
                        <AlertTriangle className="w-4 h-4" />
                        <p className="text-sm font-semibold">Verkaufs-Analyse konnte nicht geladen werden</p>
                    </div>
                    <p className="text-xs text-muted-foreground">{String(error.message || error)}</p>
                </Card>
            )}

            {isLoading && !error && <Skeleton />}

            {!isLoading && !error && (
                <>
                    <SalesKpiGrid current={current} previous={previous} />

                    {current.gaps > 0 && (
                        <p className="text-[11px] text-muted-foreground px-1">
                            {current.gaps} {current.gaps === 1 ? 'Öffnungstag hat' : 'Öffnungstage haben'} keinen
                            Tagesabschluss — als Lücke gezeigt, nicht als 0 € gewertet.
                        </p>
                    )}

                    {!hasData ? (
                        <Card className="p-6 text-center">
                            <p className="text-sm font-medium text-foreground">Keine Daten im Zeitraum</p>
                            <p className="text-xs text-muted-foreground mt-1">
                                Sobald Tagesabschlüsse gebucht sind, erscheinen hier die Kennzahlen.
                            </p>
                        </Card>
                    ) : (
                        <>
                            <RevenueTrendCard period={current} />
                            <div className="grid md:grid-cols-2 gap-2.5">
                                <WeekdayProfileCard period={current} />
                                <PaymentSplitCard period={current} />
                            </div>
                            <TopDaysCard period={current} />
                            <ArticlesEmptyCard />
                        </>
                    )}
                </>
            )}
        </div>
    );
}