import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { delta, fmtEUR2, fmtNum, fmtPct } from '@/lib/monthlyAnalysis';

function DeltaLine({ abs, rel, unit, inverse = false }) {
    if (!abs) {
        return (
            <p className="flex items-center gap-1 text-[11px] text-muted-foreground mt-1">
                <Minus className="w-3 h-3" /> unverändert
            </p>
        );
    }
    const good = inverse ? abs < 0 : abs > 0;
    const Icon = abs > 0 ? ArrowUpRight : ArrowDownRight;
    const absText = unit === '€'
        ? fmtEUR2(Math.abs(abs))
        : unit === 'Pp'
            ? `${fmtNum(Math.abs(abs))} Pp.`
            : `${Math.abs(abs)} ${abs === 1 ? 'Tag' : 'Tage'}`;

    return (
        <p className={cn(
            'flex items-center gap-1 text-[11px] font-medium mt-1',
            good ? 'text-status-ok' : 'text-status-danger',
        )}>
            <Icon className="w-3 h-3 shrink-0" />
            {absText}
            {rel != null && (
                <span className="text-muted-foreground font-normal">
                    ({rel > 0 ? '+' : '−'}{fmtNum(Math.abs(rel))} %)
                </span>
            )}
        </p>
    );
}

export default function MonthKpiGrid({ current, previous }) {
    const tiles = [
        { label: 'Umsatz', value: fmtEUR2(current.revenue), ...delta(current.revenue, previous.revenue), unit: '€' },
        { label: 'Öffnungstage', value: `${current.openingDays}`, ...delta(current.openingDays, previous.openingDays), unit: 'Tage' },
        { label: 'Ø Umsatz / Tag', value: fmtEUR2(current.avgPerDay), ...delta(current.avgPerDay, previous.avgPerDay), unit: '€' },
        { label: 'Kartenquote', value: fmtPct(current.cardShare), ...delta(current.cardShare, previous.cardShare), unit: 'Pp' },
        { label: 'Personalquote', value: fmtPct(current.laborQuote), ...delta(current.laborQuote, previous.laborQuote), unit: 'Pp', inverse: true },
        { label: 'Personalkosten', value: fmtEUR2(current.laborCost), ...delta(current.laborCost, previous.laborCost), unit: '€', inverse: true },
    ];

    return (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
            {tiles.map((t) => (
                <Card key={t.label} className="p-3.5">
                    <p className="text-[11.5px] leading-none text-muted-foreground">{t.label}</p>
                    <p className="text-[20px] font-semibold leading-none tracking-tight text-foreground tabular-nums mt-2">
                        {t.value}
                    </p>
                    <DeltaLine abs={t.abs} rel={t.rel} unit={t.unit} inverse={t.inverse} />
                </Card>
            ))}
        </div>
    );
}