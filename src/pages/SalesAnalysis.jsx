/**
 * Verkaufs-Analyse — Zeitraum-Auswertung für Manager.
 * Datenbasis: DailyRevenue (Umsatz, Zahlarten), PosTagesumsatz (Bon-Summen),
 * TimeEntry (Personalkosten), Shift (Öffnungstage), SalesReport/SalesDataItem
 * (Artikelmengen je Produkt) und Article (Einkaufspreis für den Deckungsbeitrag).
 * Keine Schätzungen, keine Platzhalter.
 */
import React, { useState } from 'react';
import { AlertTriangle, TrendingUp, Upload } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import useSalesAnalysis from '@/components/sales-analysis/useSalesAnalysis';
import PeriodPicker from '@/components/sales-analysis/PeriodPicker';
import DataStatusCard from '@/components/sales-analysis/DataStatusCard';
import SalesKpiGrid from '@/components/sales-analysis/SalesKpiGrid';
import RevenueTrendCard from '@/components/sales-analysis/RevenueTrendCard';
import WeekdayProfileCard from '@/components/sales-analysis/WeekdayProfileCard';
import PaymentSplitCard from '@/components/sales-analysis/PaymentSplitCard';
import TopDaysCard from '@/components/sales-analysis/TopDaysCard';
import ArticlesCard from '@/components/sales-analysis/ArticlesCard';
import SalesReportEmptyCard from '@/components/sales-analysis/SalesReportEmptyCard';
import SalesReportImportDialog from '@/components/sales-analysis/SalesReportImportDialog';
import { defaultSelection, monthKeyLabel } from '@/lib/salesAnalysisRange';

function Skeleton() {
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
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
    const [selection, setSelection] = useState(() => defaultSelection());
    const [importOpen, setImportOpen] = useState(false);
    const {
        current, previousYear, currentArticles, previousArticles,
        ranges, dataStatus, isLoading, error,
    } = useSalesAnalysis(selection);

    const hasPreviousYear = previousYear.daysWithClosing > 0 || previousYear.transactions > 0;
    const hasClosing = current.daysWithClosing > 0;
    const hasArticles = currentArticles.rows.length > 0;

    return (
        <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-4">
            <div className="page-header">
                <div className="min-w-0">
                    <h1 className="page-title flex items-center gap-2">
                        <TrendingUp className="w-5 h-5 text-primary" />
                        Verkaufs-Analyse
                    </h1>
                    <p className="page-subtitle">
                        {ranges.label} · Vergleich zu {ranges.prevLabel}
                    </p>
                </div>
                <Button
                    size="sm"
                    onClick={() => setImportOpen(true)}
                    className="h-auto py-2 gap-1.5 shrink-0 max-w-[48%]"
                >
                    <Upload className="w-4 h-4 shrink-0" />
                    <span className="text-[12px] leading-tight text-left">Verkaufsbericht hochladen</span>
                </Button>
            </div>

            <PeriodPicker selection={selection} onChange={setSelection} />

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
                    <DataStatusCard months={dataStatus} anchorLabel={monthKeyLabel(ranges.anchorMonth)} />

                    <SalesKpiGrid
                        current={current}
                        previousYear={previousYear}
                        articles={currentArticles}
                        previousArticles={previousArticles}
                        hasPreviousYear={hasPreviousYear}
                    />

                    {current.gaps > 0 && (
                        <p className="text-[11px] text-muted-foreground px-1">
                            {current.gaps} {current.gaps === 1 ? 'Öffnungstag hat' : 'Öffnungstage haben'} keinen
                            Tagesabschluss — als Lücke gezeigt, nicht als 0 € gewertet.
                        </p>
                    )}

                    {hasClosing ? (
                        <>
                            <RevenueTrendCard
                                period={current}
                                previous={previousYear}
                                previousLabel={ranges.prevLabel}
                                hasPreviousYear={hasPreviousYear}
                            />
                            <div className="grid md:grid-cols-2 gap-2.5">
                                <WeekdayProfileCard period={current} />
                                <PaymentSplitCard period={current} />
                            </div>
                            <TopDaysCard period={current} />
                        </>
                    ) : (
                        <Card className="p-6 text-center">
                            <p className="text-sm font-medium text-foreground">Keine Tagesabschlüsse im Zeitraum</p>
                            <p className="text-xs text-muted-foreground mt-1">
                                Sobald Tagesabschlüsse gebucht sind, erscheinen hier Umsatz, Zahlarten und Personal.
                            </p>
                        </Card>
                    )}

                    {hasArticles ? (
                        <ArticlesCard articles={currentArticles} label={ranges.label} />
                    ) : (
                        <SalesReportEmptyCard label={ranges.label} onUpload={() => setImportOpen(true)} />
                    )}
                </>
            )}

            <SalesReportImportDialog
                open={importOpen}
                onOpenChange={setImportOpen}
                defaultDate={ranges.current.to}
            />
        </div>
    );
}