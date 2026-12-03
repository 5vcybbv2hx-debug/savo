import React from 'react';
import { Card } from '@/components/ui/card';
import {
    Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { SAVO_BLUE, fmtEUR, fmtEUR2 } from '@/lib/monthlyAnalysis';

// Sa/Fr kräftig, So–Di mittel, Mi/Do gedämpft — gleiche Farbe, andere Deckkraft.
const opacityFor = (weekday) => {
    if (weekday === 6 || weekday === 5) return 1;
    if (weekday === 3 || weekday === 4) return 0.3;
    return 0.55;
};

export default function DailyRevenueBars({ month }) {
    return (
        <Card className="p-4">
            <div className="card-head mb-3">
                <div>
                    <p className="card-head-title">Tagesverlauf</p>
                    <p className="card-head-meta">Umsatz je Tag · Sa/Fr hervorgehoben</p>
                </div>
                <span className="chip bg-surface text-muted-foreground shrink-0">
                    {month.openingDays} Öffnungstage
                </span>
            </div>
            <div className="h-56 -ml-2">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={month.chart} margin={{ top: 18, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                        <XAxis
                            dataKey="day"
                            interval={0}
                            tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }}
                            axisLine={{ stroke: 'hsl(var(--border))' }}
                            tickLine={false}
                        />
                        <YAxis
                            width={34}
                            tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                        />
                        <Tooltip
                            labelFormatter={(_, payload) => payload?.[0]?.payload?.label || ''}
                            formatter={(v) => [fmtEUR2(v), 'Umsatz']}
                            contentStyle={{
                                backgroundColor: 'hsl(var(--card))',
                                border: '1px solid hsl(var(--border))',
                                borderRadius: 8,
                                fontSize: 12,
                            }}
                        />
                        <Bar dataKey="total" radius={[3, 3, 0, 0]}>
                            {month.chart.map((d) => (
                                <Cell key={d.iso} fill={SAVO_BLUE} fillOpacity={opacityFor(d.weekday)} />
                            ))}
                            <LabelList
                                dataKey="total"
                                position="top"
                                formatter={(v) => (v > 3000 ? fmtEUR(v) : '')}
                                style={{ fontSize: 9.5, fill: 'hsl(var(--muted-foreground))' }}
                            />
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: SAVO_BLUE }} /> Fr / Sa
                </span>
                <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: SAVO_BLUE, opacity: 0.55 }} /> So – Di
                </span>
                <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: SAVO_BLUE, opacity: 0.3 }} /> Mi / Do
                </span>
                <span className="ml-auto">Werte über 3.000 € beschriftet</span>
            </div>
        </Card>
    );
}