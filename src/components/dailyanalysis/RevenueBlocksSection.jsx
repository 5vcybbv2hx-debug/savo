import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Layers, FileText, AlertTriangle } from 'lucide-react';

const euro = (value) => `${(Number(value) || 0).toFixed(2)} €`;

/**
 * Rein lesende Sektion: die Tagesblöcke (RevenueBlock) eines Datums.
 * Schreibt nichts, verändert keine bestehenden Abrechnungen.
 */
export default function RevenueBlocksSection({ date, dayRevenue }) {
    const { data: blocks = [] } = useQuery({
        queryKey: ['revenue-blocks', date],
        queryFn: async () => {
            const res = await base44.entities.RevenueBlock.filter({ date }, { sort: 'sort_order', limit: 50 });
            return res.items || res;
        },
        enabled: !!date,
        staleTime: 60_000,
    });

    if (!blocks.length) return null;

    const sum = (key) => blocks.reduce((total, block) => total + (Number(block[key]) || 0), 0);
    const blockSum = sum('revenue');
    const dayValue = Number(dayRevenue) || 0;
    const diff = blockSum - dayValue;

    return (
        <div className="bg-card rounded-xl p-4 mt-6 space-y-3">
            <h3 className="text-[13.5px] font-medium text-muted-foreground tracking-tight flex items-center gap-2">
                <Layers className="w-4 h-4" /> Blöcke des Tages
            </h3>

            <div className="space-y-2">
                {blocks.map((block) => (
                    <div key={block.id} className="rounded-lg bg-surface p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-foreground">
                                {block.label || block.block || 'Block'}
                            </span>
                            <span className="text-sm font-semibold text-status-ok">{euro(block.revenue)}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
                            <span>Bar {euro(block.revenue_cash)}</span>
                            <span>Karte {euro(block.revenue_ec)}</span>
                            {block.revenue_tips ? <span>Trinkgeld {euro(block.revenue_tips)}</span> : null}
                            {block.labor_cost ? <span>Personal {euro(block.labor_cost)}</span> : null}
                            {block.staff_count ? <span>{block.staff_count} Mitarbeiter</span> : null}
                            {block.registers ? <span>Kasse: {block.registers}</span> : null}
                            {block.receipt_url ? (
                                <a
                                    href={block.receipt_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-primary hover:underline"
                                >
                                    <FileText className="w-3.5 h-3.5" /> Beleg
                                </a>
                            ) : null}
                        </div>
                        {block.notes ? <p className="text-[12px] text-muted-foreground">{block.notes}</p> : null}
                    </div>
                ))}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border">
                <span className="text-sm font-medium text-foreground">Summe der Blöcke</span>
                <span className="text-sm font-semibold text-foreground">{euro(blockSum)}</span>
            </div>

            {Math.abs(diff) >= 0.01 && (
                <div className="flex items-start gap-2 rounded-lg bg-status-warn/10 p-2 text-[12px] text-status-warn">
                    <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <span>
                        Blocksumme weicht um {euro(Math.abs(diff))} vom Tageswert ({euro(dayValue)}) ab.
                    </span>
                </div>
            )}
        </div>
    );
}