import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { fmtNum, fmtPct, relDelta } from '@/lib/salesAnalysis';
import Money from '@/components/money/Money';

function DeltaLine({ current, previous, inverse }) {
    const rel = relDelta(current, previous);

    if (rel == null) {
        return <p className="text-[11px] text-muted-foreground mt-1">kein Vergleich</p>;
    }
    if (Math.abs(rel) < 0.05) {
        return (
            <p className="flex items-center gap-1 text-[11px] text-muted-foreground mt-1">
                <Minus className="w-3 h-3" /> 0 %
            </p>
        );
    }

    const up = rel > 0;
    const good = inverse ? !up : up;
    const Icon = up ? ArrowUpRight : ArrowDownRight;

    return (
        <p className={cn(
            'flex items-center gap-1 text-[11px] font-medium mt-1 tabular-nums',
            good ? 'text-status-ok' : 'text-status-danger',
        )}>
            <Icon className="w-3 h-3 shrink-0" />
            {up ? '+' : '−'}{fmtNum(Math.abs(rel))} %
        </p>
    );
}

export default function SalesKpiGrid({ current, previous }) {
    const tiles = [
        { label: 'Umsatz', value: <Money value={current.revenue} />, cur: current.revenue, prev: previous.revenue },
        { label: 'Öffnungstage', value: String(current.openingDays), cur: current.openingDays, prev: previous.openingDays },
        { label: 'Ø Umsatz je Öffnungstag', value: <Money value={current.avgPerDay} />, cur: current.avgPerDay, prev: previous.avgPerDay },
        { label: 'Kartenquote', value: fmtPct(current.cardShare), cur: current.cardShare, prev: previous.cardShare },
        { label: 'Personalquote', value: fmtPct(current.laborQuote), cur: current.laborQuote, prev: previous.laborQuote, inverse: true },
        { label: 'Personalkosten je Öffnungstag', value: <Money value={current.laborPerDay} />, cur: current.laborPerDay, prev: previous.laborPerDay, inverse: true },
    ];

    return (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
            {tiles.map((t) => (
                <Card key={t.label} className="p-3.5">
                    <p className="text-[11.5px] leading-tight text-muted-foreground">{t.label}</p>
                    <p className="text-[20px] font-semibold leading-none tracking-tight text-foreground tabular-nums mt-2">
                        {t.value}
                    </p>
                    <DeltaLine current={t.cur} previous={t.prev} inverse={t.inverse} />
                </Card>
            ))}
        </div>
    );
}