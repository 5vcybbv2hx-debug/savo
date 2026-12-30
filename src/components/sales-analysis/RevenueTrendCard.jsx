import React, { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import {
    CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { MUTED_GREY, SAVO_BLUE } from '@/lib/salesAnalysis';
import { useMoneyText } from '@/components/money/Money';

const tooltipStyle = {
    backgroundColor: 'hsl(var(--card))',
    border: '1px solid hsl(var(--border))',
    borderRadius: 8,
    fontSize: 12,
};

/**
 * Umsatzverlauf mit zweiter Linie: derselbe Zeitraum des Vorjahres.
 * Fehlt das Vorjahr, steht das als Zeile da statt einer leeren Grafik.
 */
export default function RevenueTrendCard({ period, previous, previousLabel, hasPreviousYear }) {
    const money = useMoneyText();
    const gaps = period.gaps;
    const note = `${period.daysWithClosing} ${period.daysWithClosing === 1 ? 'Tag' : 'Tage'} mit Tagesabschluss`
        + (gaps > 0 ? ` · ${gaps} ${gaps === 1 ? 'Lücke' : 'Lücken'} ohne Abschluss` : '');

    const data = useMemo(() => {
        const prevByDay = new Map(
            (previous?.rows || [])
                .filter((r) => r.hasClosing)
                .map((r) => [r.iso.slice(5), r.total]),
        );
        return period.rows
            .filter((r) => r.open)
            .map((r) => ({
                label: r.label,
                total: r.hasClosing ? r.total : null,
                prev: hasPreviousYear ? (prevByDay.get(r.iso.slice(5)) ?? null) : null,
            }));
    }, [period.rows, previous?.rows, hasPreviousYear]);

    return (
        <Card className="p-4">
            <p className="card-head-title">Umsatzverlauf</p>
            <p className="card-head-meta">{note}</p>

            {hasPreviousYear ? (
                <div className="flex items-center gap-3 mt-2 text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                        <span className="w-3 h-[2px] rounded-full" style={{ background: SAVO_BLUE }} />
                        aktueller Zeitraum
                    </span>
                    <span className="flex items-center gap-1.5">
                        <span className="w-3 h-[2px] rounded-full" style={{ background: MUTED_GREY }} />
                        {previousLabel}
                    </span>
                </div>
            ) : (
                <p className="text-[11px] text-muted-foreground mt-2">kein Vorjahr vorhanden</p>
            )}

            <div className="h-[220px] mt-3 -ml-2">
                <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data} margin={{ top: 6, right: 10, bottom: 0, left: 0 }}>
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
                            formatter={(v, key) => [money(v), key === 'prev' ? previousLabel : 'aktuell']}
                            contentStyle={tooltipStyle}
                        />
                        {hasPreviousYear && (
                            <Line
                                type="monotone"
                                dataKey="prev"
                                stroke={MUTED_GREY}
                                strokeWidth={1.6}
                                strokeDasharray="4 3"
                                dot={false}
                                connectNulls={false}
                            />
                        )}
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