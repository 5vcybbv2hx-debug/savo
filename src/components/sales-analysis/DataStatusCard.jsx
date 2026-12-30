import React from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { monthKeyLabel } from '@/lib/salesAnalysisRange';

const chip = (ok) => cn(
    'chip',
    ok ? 'bg-status-ok/12 text-status-ok' : 'bg-secondary text-muted-foreground',
);

/**
 * Datenlage: eine Zeile, die zeigt, für welche Monate Bon-Summen
 * (Bestellbericht) und Artikelmengen (Verkaufsbericht) vorliegen.
 */
export default function DataStatusCard({ months, anchorLabel }) {
    const missingArticles = months.filter((m) => !m.hasArticles).map((m) => monthKeyLabel(m.key));
    const missingBons = months.filter((m) => !m.hasBons).map((m) => monthKeyLabel(m.key));

    return (
        <Card className="p-4">
            <p className="card-head-title">Datenlage</p>
            <p className="card-head-meta">
                Bons = Bestellbericht (Umsatzquelle) · Artikel = Verkaufsbericht (Mengen) · bis {anchorLabel}
            </p>

            <div className="flex gap-1.5 overflow-x-auto scrollbar-hide mt-3 -mx-1 px-1">
                {months.map((m) => (
                    <div key={m.key} className="shrink-0 rounded-xl bg-surface px-2.5 py-2 min-w-[96px]">
                        <p className="text-[11px] font-semibold text-foreground">{monthKeyLabel(m.key)}</p>
                        <div className="flex items-center gap-1 mt-1.5">
                            <span className={chip(m.hasBons)}>Bons</span>
                            <span className={chip(m.hasArticles)}>Artikel</span>
                        </div>
                    </div>
                ))}
            </div>

            <div className="mt-2.5 space-y-0.5">
                {missingArticles.length > 0 && (
                    <p className="text-[11px] text-muted-foreground">
                        Ohne Verkaufsbericht: {missingArticles.join(', ')}
                    </p>
                )}
                {missingBons.length > 0 && (
                    <p className="text-[11px] text-muted-foreground">
                        Ohne Bestellbericht: {missingBons.join(', ')}
                    </p>
                )}
            </div>
        </Card>
    );
}