import React from 'react';
import { Card } from '@/components/ui/card';
import {
    CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { SAVO_BLUE } from '@/lib/salesAnalysis';
import { useMoneyText } from '@/components/money/Money';

const tooltipStyle = {
    backgroundColor: 'hsl(var(--card))',
    border: '1px solid hsl(var(--border))',
    borderRadius: 8,
    fontSize: 12,
};

export default function RevenueTrendCard({ period }) {
    const money = useMoneyText();
    const gaps = period.gaps;
    const note = `${period.daysWithClosing} ${period.daysWithClosing === 1 ? 'Tag' : 'Tage'} mit Tagesabschluss`
        + (gaps > 0 ? ` · ${gaps} ${gaps === 1 ? 'Lücke' : 'Lücken'} ohne Abschluss` : '');

    return (
        <Card className="p-4">
            <p className="card-head-title">Umsatzverlauf</p>
            <p className="card-head-meta">{note}</p>

            <div className="h-[220px] mt-3 -ml-2">
                <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={period.trend} margin={{ top: 6, right: 10, bottom: 0, left: 0 }}>
                        <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                            dataKey="label"
                            tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                            axisLine={false}
                            tickLine={false}
                            minTickGap={26}
                        />
                        <YAxis
                            tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                            axisLine={false}
                            tickLine={false}
                            width={58}
                            tickFormatter={(v) => money(v, 0)}
                        />
                        <Tooltip
                            formatter={(v) => [money(v), 'Umsatz']}
                            contentStyle={tooltipStyle}
                        />
                        <Line
                            type="monotone"
                            dataKey="total"
                            stroke={SAVO_BLUE}
                            strokeWidth={2}
                            dot={false}
                            activeDot={{ r: 3 }}
                            connectNulls={false}
                        />
                    </LineChart>
                </ResponsiveContainer>
            </div>
        </Card>
    );
}