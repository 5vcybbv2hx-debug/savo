import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fmtEUR } from './cashBagDenoms';
import { loadDeficits, fmtDay } from './cashBagDeficit';

const RANGES = [
    { days: 30, label: '30 Tage' },
    { days: 90, label: '90 Tage' },
    { days: 365, label: 'Jahr' },
];

/**
 * Auswertung „Fehlbeträge" — je Person Anzahl, Summe und letzter Fall.
 * Reiner Vermerk: keine Buchung, kein Einfluss auf Umsatz oder Kassenbestand.
 */
export default function CashBagDeficitStats() {
    const [days, setDays] = useState(30);

    const { data = [], isLoading } = useQuery({
        queryKey: ['cash-bag-deficits', days],
        queryFn: () => loadDeficits(days),
        staleTime: 60 * 1000,
    });

    return (
        <div className="pt-2 border-t border-border space-y-1.5">
            <div className="flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-status-danger shrink-0" />
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex-1">
                    Fehlbeträge
                </p>
                <div className="flex gap-1 shrink-0">
                    {RANGES.map((range) => (
                        <button
                            key={range.days}
                            type="button"
                            onClick={() => setDays(range.days)}
                            className={cn(
                                'h-8 px-2.5 rounded-lg text-[11px] font-semibold transition-colors',
                                days === range.days
                                    ? 'bg-primary text-primary-foreground'
                                    : 'bg-secondary text-muted-foreground'
                            )}
                        >
                            {range.label}
                        </button>
                    ))}
                </div>
            </div>

            {isLoading && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Lade Fehlbeträge…
                </div>
            )}

            {!isLoading && data.length === 0 && (
                <p className="text-xs text-muted-foreground">Keine Fehlbeträge im Zeitraum.</p>
            )}

            {data.map((row) => (
                <div key={row.label} className="flex items-center gap-2 text-[12px]">
                    <span className="truncate text-foreground min-w-0">{row.label}</span>
                    <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">{row.count}×</span>
                    <span className="w-[78px] shrink-0 text-right font-bold tabular-nums text-status-danger">
                        {fmtEUR(row.sum)}
                    </span>
                    <span className="w-[86px] shrink-0 text-right tabular-nums text-muted-foreground">
                        {fmtDay(row.last)}
                    </span>
                </div>
            ))}
        </div>
    );
}