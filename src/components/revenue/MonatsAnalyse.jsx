import React, { useMemo, useState } from 'react';
import { AlertTriangle, BarChart3 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import useMonthlyAnalysis from './useMonthlyAnalysis';
import MonthKpiGrid from './MonthKpiGrid';
import DailyRevenueBars from './DailyRevenueBars';
import PaymentDonut from './PaymentDonut';
import WeekdayBars from './WeekdayBars';
import LaborQuoteCompare from './LaborQuoteCompare';
import TopBottomDays from './TopBottomDays';
import DailyTable from './DailyTable';
import { monthKeyOf, monthLabel, shiftMonthKey } from '@/lib/monthlyAnalysis';

function Skeleton() {
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                    <Card key={i} className="p-3.5">
                        <div className="h-2.5 w-20 rounded bg-surface animate-pulse" />
                        <div className="h-5 w-28 rounded bg-surface animate-pulse mt-3" />
                        <div className="h-2 w-16 rounded bg-surface animate-pulse mt-2.5" />
                    </Card>
                ))}
            </div>
            <Card className="p-4">
                <div className="h-56 rounded-xl bg-surface animate-pulse" />
            </Card>
        </div>
    );
}

export default function MonatsAnalyse() {
    const [month, setMonth] = useState(() => shiftMonthKey(monthKeyOf(new Date()), -1));
    const { current, previous, isLoading, error } = useMonthlyAnalysis(month);

    const options = useMemo(() => {
        const now = new Date();
        return Array.from({ length: 24 }, (_, i) => shiftMonthKey(monthKeyOf(now), -i));
    }, []);

    return (
        <section className="space-y-4">
            <div className="page-header">
                <div>
                    <h1 className="page-title flex items-center gap-2">
                        <BarChart3 className="w-5 h-5 text-primary" />
                        Monatsanalyse
                    </h1>
                    <p className="page-subtitle">
                        Umsatz, Zahlarten und Personal · Vergleich zu {monthLabel(previous.key)}
                    </p>
                </div>
                <Select value={month} onValueChange={setMonth}>
                    <SelectTrigger className="w-[172px] h-9 shrink-0">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {options.map((key) => (
                            <SelectItem key={key} value={key}>{monthLabel(key)}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>

            {error && (
                <Card className="p-4 border-destructive/40">
                    <div className="flex items-center gap-2 text-destructive mb-1">
                        <AlertTriangle className="w-4 h-4" />
                        <p className="text-sm font-semibold">Monatsanalyse konnte nicht geladen werden</p>
                    </div>
                    <p className="text-xs text-muted-foreground">{String(error.message || error)}</p>
                </Card>
            )}

            {isLoading && !error && <Skeleton />}

            {!isLoading && !error && (
                <>
                    <MonthKpiGrid current={current} previous={previous} />

                    {current.openingDays === 0 ? (
                        <Card className="p-6 text-center">
                            <p className="text-sm text-foreground font-medium">Keine Umsatzdaten im {monthLabel(month)}</p>
                            <p className="text-xs text-muted-foreground mt-1">
                                Sobald Tagesabschlüsse gebucht sind, erscheinen hier die Kennzahlen.
                            </p>
                        </Card>
                    ) : (
                        <>
                            <DailyRevenueBars month={current} />
                            <div className="grid md:grid-cols-2 gap-4">
                                <PaymentDonut month={current} />
                                <WeekdayBars month={current} />
                            </div>
                            <LaborQuoteCompare current={current} previous={previous} />
                            <TopBottomDays month={current} />
                            <DailyTable month={current} />
                        </>
                    )}
                </>
            )}
        </section>
    );
}