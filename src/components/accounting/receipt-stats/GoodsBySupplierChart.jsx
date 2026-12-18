import React from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { monthShort } from '@/lib/receiptStats';
import { eur, AXIS_TICK, TOOLTIP_STYLE, SERIES_COLORS, StatsCard, EmptyHint } from './format';

export default function GoodsBySupplierChart({ rows = [], suppliers = [] }) {
    const hasData = rows.some(row => suppliers.some(name => (row[name] || 0) > 0));

    return (
        <StatsCard title="Wareneinsatz je Monat" subtitle="Gestapelt nach Lieferant, netto">
            {!hasData ? (
                <EmptyHint />
            ) : (
                <>
                    <ResponsiveContainer width="100%" height={220}>
                        <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                            <XAxis
                                dataKey="month"
                                tickFormatter={monthShort}
                                tick={AXIS_TICK}
                                axisLine={false}
                                tickLine={false}
                            />
                            <YAxis
                                tick={AXIS_TICK}
                                axisLine={false}
                                tickLine={false}
                                width={44}
                                tickFormatter={v => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : v)}
                            />
                            <Tooltip
                                contentStyle={TOOLTIP_STYLE}
                                labelFormatter={monthShort}
                                formatter={(value, name) => [eur(value), name]}
                            />
                            {suppliers.map((name, index) => (
                                <Bar
                                    key={name}
                                    dataKey={name}
                                    stackId="goods"
                                    fill={SERIES_COLORS[index % SERIES_COLORS.length]}
                                    radius={index === suppliers.length - 1 ? [6, 6, 0, 0] : 0}
                                />
                            ))}
                        </BarChart>
                    </ResponsiveContainer>

                    <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5">
                        {suppliers.map((name, index) => (
                            <span key={name} className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span
                                    className="w-2 h-2 rounded-full"
                                    style={{ background: SERIES_COLORS[index % SERIES_COLORS.length] }}
                                />
                                {name}
                            </span>
                        ))}
                    </div>
                </>
            )}
        </StatsCard>
    );
}