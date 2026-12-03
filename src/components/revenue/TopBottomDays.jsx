import React from 'react';
import { Card } from '@/components/ui/card';
import { WEEKDAY_SHORT, fmtEUR2, fmtPct } from '@/lib/monthlyAnalysis';

function DayList({ title, hint, days, tone }) {
    return (
        <div>
            <div className="flex items-baseline justify-between gap-2 mb-2">
                <p className="card-head-title">{title}</p>
                <span className="card-head-meta">{hint}</span>
            </div>
            <div className="space-y-1.5">
                {days.length === 0 && (
                    <p className="text-[12px] text-muted-foreground py-3">Keine Öffnungstage im Monat.</p>
                )}
                {days.map((d, i) => (
                    <div key={d.iso} className="flex items-center gap-2 rounded-xl bg-surface px-2.5 py-2">
                        <span className="text-[11px] text-muted-foreground tabular-nums w-3">{i + 1}</span>
                        <span className="text-[12px] text-foreground tabular-nums">
                            {d.day}.{d.iso.slice(5, 7)}.
                        </span>
                        <span className="text-[11px] text-muted-foreground">{WEEKDAY_SHORT[d.weekday]}</span>
                        <span className="ml-auto text-[12px] font-medium text-foreground tabular-nums">
                            {fmtEUR2(d.total)}
                        </span>
                        <span className={`text-[11px] tabular-nums w-12 text-right ${tone}`}>
                            {fmtPct(d.quote)}
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}

export default function TopBottomDays({ month }) {
    const sorted = [...month.rows].sort((a, b) => b.total - a.total);
    const top = sorted.slice(0, 5);
    const weakest = sorted.slice(-3).reverse();

    return (
        <Card className="p-4">
            <div className="grid md:grid-cols-2 gap-5">
                <DayList title="Top-5-Tage" hint="Umsatz · Quote" days={top} tone="text-muted-foreground" />
                <DayList title="Schwächste Tage" hint="3 schwächste" days={weakest} tone="text-status-warn" />
            </div>
        </Card>
    );
}