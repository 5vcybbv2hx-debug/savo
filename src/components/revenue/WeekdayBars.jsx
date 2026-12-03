import React from 'react';
import { Card } from '@/components/ui/card';
import {
    Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { SAVO_BLUE, fmtEUR2, fmtPct, weekdaySummary } from '@/lib/monthlyAnalysis';

const opacityFor = (weekday) => {
    if (weekday === 6 || weekday === 5) return 1;
    if (weekday === 3 || weekday === 4) return 0.3;
    return 0.55;
};

export default function WeekdayBars({ month }) {
    const data = weekdaySummary(month.rows);

    return (
        <Card className="p-4">
            <p className="card-head-title">Wochentagsverteilung</p>
            <p className="card-head-meta">Anteil am Monatsumsatz</p>
            <div className="h-[220px] mt-3 -ml-1">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data} layout="vertical" margin={{ top: 0, right: 46, bottom: 0, left: 0 }}>
                        <XAxis type="number" hide domain={[0, 'dataMax']} />
                        <YAxis
                            type="category"
                            dataKey="label"
                            width={26}
                            tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                            axisLine={false}
                            tickLine={false}
                        />
                        <Tooltip
                            cursor={{ fill: 'hsl(var(--border) / 0.35)' }}
                            formatter={(v) => [fmtPct(v), 'Anteil']}
                            contentStyle={{
                                backgroundColor: 'hsl(var(--card))',
                                border: '1px solid hsl(var(--border))',
                                borderRadius: 8,
                                fontSize: 12,
                            }}
                        />
                        <Bar dataKey="share" radius={[0, 3, 3, 0]} barSize={13}>
                            {data.map((d) => (
                                <Cell key={d.label} fill={SAVO_BLUE} fillOpacity={opacityFor(d.weekday)} />
                            ))}
                            <LabelList
                                dataKey="share"
                                position="right"
                                formatter={(v) => fmtPct(v)}
                                style={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                            />
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
            <div className="mt-2 space-y-1">
                {[...data].filter((d) => d.days > 0).sort((a, b) => b.total - a.total).slice(0, 2).map((d) => (
                    <p key={d.label} className="text-[11px] text-muted-foreground">
                        {d.label}: {fmtEUR2(d.total)} an {d.days} {d.days === 1 ? 'Tag' : 'Tagen'} · Ø {fmtEUR2(d.avg)}
                    </p>
                ))}
            </div>
        </Card>
    );
}