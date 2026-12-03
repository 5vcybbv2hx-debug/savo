import React from 'react';
import { Card } from '@/components/ui/card';
import {
    Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
    MUTED_GREY, SAVO_BLUE, fmtEUR2, fmtNum, fmtPct, monthLabel,
} from '@/lib/monthlyAnalysis';

export default function LaborQuoteCompare({ current, previous }) {
    const data = [
        {
            name: monthLabel(current.key).split(' ')[0].slice(0, 3),
            full: monthLabel(current.key),
            quote: current.laborQuote,
            hours: current.laborHours,
            cost: current.laborCost,
            current: true,
        },
        {
            name: monthLabel(previous.key).split(' ')[0].slice(0, 3),
            full: monthLabel(previous.key),
            quote: previous.laborQuote,
            hours: previous.laborHours,
            cost: previous.laborCost,
            current: false,
        },
    ];

    return (
        <Card className="p-4">
            <p className="card-head-title">Personalquote im Vergleich</p>
            <p className="card-head-meta">Personalkosten am Umsatz</p>
            <div className="h-40 mt-3">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data} margin={{ top: 20, right: 4, bottom: 0, left: 0 }}>
                        <XAxis
                            dataKey="name"
                            tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                            axisLine={false}
                            tickLine={false}
                        />
                        <YAxis hide domain={[0, 'dataMax']} />
                        <Tooltip
                            cursor={{ fill: 'hsl(var(--border) / 0.35)' }}
                            labelFormatter={(_, payload) => payload?.[0]?.payload?.full || ''}
                            formatter={(v) => [fmtPct(v), 'Personalquote']}
                            contentStyle={{
                                backgroundColor: 'hsl(var(--card))',
                                border: '1px solid hsl(var(--border))',
                                borderRadius: 8,
                                fontSize: 12,
                            }}
                        />
                        <Bar dataKey="quote" radius={[4, 4, 0, 0]} maxBarSize={64}>
                            {data.map((d) => (
                                <Cell key={d.full} fill={d.current ? SAVO_BLUE : MUTED_GREY} />
                            ))}
                            <LabelList
                                dataKey="quote"
                                position="top"
                                formatter={(v) => fmtPct(v)}
                                style={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                            />
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3">
                {data.map((d) => (
                    <div key={d.full} className="stat-block">
                        <p className="stat-label truncate">{d.full}</p>
                        <p className="text-[12px] text-foreground tabular-nums mt-1.5">
                            {fmtNum(d.hours)} h · {fmtEUR2(d.cost)}
                        </p>
                    </div>
                ))}
            </div>
        </Card>
    );
}