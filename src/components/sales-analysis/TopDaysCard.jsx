import React from 'react';
import { Card } from '@/components/ui/card';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import Money from '@/components/money/Money';

function DayRow({ row, weekday }) {
    return (
        <div className="flex items-center gap-2 py-1.5">
            <span className="text-[12px] text-muted-foreground tabular-nums w-16 shrink-0">{row.day}</span>
            <span className="text-[11px] text-muted-foreground w-6 shrink-0">{weekday}</span>
            <span className="text-[12.5px] font-medium text-foreground tabular-nums ml-auto"><Money value={row.total} /></span>
        </div>
    );
}

const WEEKDAY = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export default function TopDaysCard({ period }) {
    const hasDays = period.top.length > 0;

    return (
        <div className="grid md:grid-cols-2 gap-2.5">
            <Card className="p-4">
                <div className="flex items-center gap-1.5">
                    <ArrowUpRight className="w-3.5 h-3.5 text-status-ok" />
                    <p className="card-head-title">Top 5 Tage</p>
                </div>
                <div className="mt-2 divide-y divide-border">
                    {hasDays ? period.top.map((r) => (
                        <DayRow key={r.iso} row={r} weekday={WEEKDAY[r.weekday]} />
                    )) : (
                        <p className="text-[12px] text-muted-foreground py-2">Keine Tage im Zeitraum.</p>
                    )}
                </div>
            </Card>

            <Card className="p-4">
                <div className="flex items-center gap-1.5">
                    <ArrowDownRight className="w-3.5 h-3.5 text-status-warn" />
                    <p className="card-head-title">Schwächste 3 Tage</p>
                </div>
                <div className="mt-2 divide-y divide-border">
                    {hasDays ? period.weakest.map((r) => (
                        <DayRow key={r.iso} row={r} weekday={WEEKDAY[r.weekday]} />
                    )) : (
                        <p className="text-[12px] text-muted-foreground py-2">Keine Tage im Zeitraum.</p>
                    )}
                </div>
            </Card>
        </div>
    );
}