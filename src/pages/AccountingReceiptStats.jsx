import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format, subMonths, addMonths, endOfMonth } from 'date-fns';
import { de } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import {
    monthsBack, monthOf, summarize, goodsByMonth, goodsByGroup,
    supplierComparison, depositBalance, priceIncreases, openLines,
} from '@/lib/receiptStats';
import StatsKpis from '@/components/accounting/receipt-stats/StatsKpis';
import GoodsBySupplierChart from '@/components/accounting/receipt-stats/GoodsBySupplierChart';
import GroupDonut from '@/components/accounting/receipt-stats/GroupDonut';
import PriceDevelopment from '@/components/accounting/receipt-stats/PriceDevelopment';
import SupplierComparison from '@/components/accounting/receipt-stats/SupplierComparison';
import DepositBalance from '@/components/accounting/receipt-stats/DepositBalance';
import OpenMatching from '@/components/accounting/receipt-stats/OpenMatching';
import ArticleAssignDialog from '@/components/accounting/receipt-stats/ArticleAssignDialog';
import { rememberSupplierArticleName } from '@/lib/supplierArticleNames';

const currentMonth = () => format(new Date(), 'yyyy-MM');

export default function AccountingReceiptStats() {
    const [month, setMonth] = useState(currentMonth);
    const [assignTarget, setAssignTarget] = useState(null);
    const queryClient = useQueryClient();

    const monthDate = new Date(`${month}-01T00:00:00`);
    const previousMonth = format(subMonths(monthDate, 1), 'yyyy-MM');
    const from = `${format(subMonths(monthDate, 5), 'yyyy-MM')}-01`;
    const to = format(endOfMonth(monthDate), 'yyyy-MM-dd');

    const { data: lines = [], isLoading } = useQuery({
        queryKey: ['receipt-lines', from, to],
        queryFn: async () => {
            const result = await base44.entities.ReceiptLine.filter(
                { receipt_date: { $gte: from, $lte: to } },
                { sort: '-receipt_date', limit: 3000 }
            );
            return result?.items ?? result ?? [];
        },
        staleTime: 60_000,
    });

    const { data: articles = [] } = useQuery({
        queryKey: ['articles-for-matching'],
        queryFn: () => base44.entities.Article.list(),
        staleTime: 5 * 60_000,
    });

    const updateLine = useMutation({
        mutationFn: ({ id, data }) => base44.entities.ReceiptLine.update(id, data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['receipt-lines'] });
            toast.success('Position aktualisiert');
        },
    });

    const months = useMemo(() => monthsBack(month, 6), [month]);
    const monthLines = useMemo(() => lines.filter(line => monthOf(line.receipt_date) === month), [lines, month]);
    const previousLines = useMemo(
        () => lines.filter(line => monthOf(line.receipt_date) === previousMonth),
        [lines, previousMonth]
    );

    const kpis = useMemo(() => summarize(monthLines), [monthLines]);
    const previousKpis = useMemo(() => summarize(previousLines), [previousLines]);
    const monthlyGoods = useMemo(() => goodsByMonth(lines, months), [lines, months]);
    const groups = useMemo(() => goodsByGroup(monthLines), [monthLines]);
    const comparison = useMemo(() => supplierComparison(monthLines), [monthLines]);
    const deposits = useMemo(() => depositBalance(monthLines), [monthLines]);
    const increases = useMemo(() => priceIncreases(lines), [lines]);
    const unmatched = useMemo(() => openLines(monthLines), [monthLines]);

    const handlePickArticle = async article => {
        updateLine.mutate({
            id: assignTarget.id,
            data: { article_id: article.id, match_status: 'zugeordnet' },
        });
        // Abweichende Bezeichnung als Lieferantenbezeichnung am Artikel merken
        await rememberSupplierArticleName(article, assignTarget, assignTarget.supplier_name);
        queryClient.invalidateQueries({ queryKey: ['articles-for-matching'] });
        setAssignTarget(null);
    };

    const handleMarkNotOurs = line => {
        updateLine.mutate({ id: line.id, data: { match_status: 'nicht_unser_artikel' } });
    };

    return (
        <div className="min-h-screen bg-background pb-24 md:pb-8">
            <div className="max-w-5xl mx-auto px-5 py-5 space-y-4">

                <div className="flex items-center justify-between gap-2">
                    <div>
                        <h1 className="page-title">Belege-Statistik</h1>
                        <p className="page-subtitle">Wareneinsatz, Preise, Lieferanten, Pfand</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <button
                            onClick={() => setMonth(format(subMonths(monthDate, 1), 'yyyy-MM'))}
                            className="w-8 h-8 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-accent transition-all"
                            title="Vormonat"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <span className="text-[13.5px] font-semibold text-foreground min-w-[110px] text-center">
                            {format(monthDate, 'MMMM yyyy', { locale: de })}
                        </span>
                        <button
                            onClick={() => setMonth(format(addMonths(monthDate, 1), 'yyyy-MM'))}
                            className="w-8 h-8 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-accent transition-all"
                            title="Folgemonat"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                {isLoading ? (
                    <div className="flex items-center justify-center py-20">
                        <div className="w-7 h-7 border-2 border-track border-t-primary rounded-full animate-spin" />
                    </div>
                ) : (
                    <>
                        <StatsKpis current={kpis} previous={previousKpis} />

                        {monthLines.length === 0 ? (
                            <div className="rounded-2xl border border-border bg-card px-4 py-12 text-center">
                                <p className="text-[13.5px] font-medium text-foreground">Noch keine Positionen erfasst</p>
                                <p className="mt-1 text-[12px] text-muted-foreground">
                                    Sobald Belegpositionen für {format(monthDate, 'MMMM yyyy', { locale: de })} vorliegen,
                                    erscheinen hier Wareneinsatz, Preise und Pfand.
                                </p>
                            </div>
                        ) : (
                            <>
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                    <GoodsBySupplierChart rows={monthlyGoods.rows} suppliers={monthlyGoods.suppliers} />
                                    <GroupDonut data={groups} />
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                    <PriceDevelopment lines={lines} increases={increases} />
                                    <SupplierComparison rows={comparison} />
                                </div>

                                <DepositBalance data={deposits} />

                                <OpenMatching
                                    lines={unmatched}
                                    onAssign={setAssignTarget}
                                    onMarkNotOurs={handleMarkNotOurs}
                                    pending={updateLine.isPending}
                                />
                            </>
                        )}
                    </>
                )}
            </div>

            <ArticleAssignDialog
                line={assignTarget}
                articles={articles}
                onClose={() => setAssignTarget(null)}
                onPick={handlePickArticle}
            />
        </div>
    );
}