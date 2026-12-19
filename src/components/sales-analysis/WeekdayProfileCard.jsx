import React from 'react';
import { Card } from '@/components/ui/card';
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SAVO_BLUE } from '@/lib/salesAnalysis';
import Money, { useMoneyText } from '@/components/money/Money';

const tooltipStyle = {
    backgroundColor: 'hsl(var(--card))',
    border: '1px solid hsl(var(--border))',
    borderRadius: 8,
    fontSize: 12,
};

const opacityFor = (weekday) => {
    if (weekday === 5 || weekday === 6) return 1;
    if (weekday === 3 || weekday === 4) return 0.3;
    return 0.55;
};

export default function WeekdayProfileCard({ period }) {
    const money = useMoneyText();
    const data = period.weekday.filter((d) => d.days > 0);

    return (
        <Card className="p-4">
            <p className="card-head-title">Wochentagsprofil</p>
            <p className="card-head-meta">Ø Umsatz je Wochentag · nur Tage mit Tagesabschluss</p>

            {data.length === 0 ? (
                <p className="text-[12px] text-muted-foreground mt-4">Keine Wochentage im Zeitraum.</p>
            ) : (
                <>
                    <div className="h-[220px] mt-3 -ml-1">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={data} layout="vertical" margin={{ top: 0, right: 58, bottom: 0, left: 0 }}>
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
                                    formatter={(v) => [money(v), 'Ø Umsatz']}
                                    contentStyle={tooltipStyle}
                                />
                                <Bar dataKey="avg" radius={[0, 3, 3, 0]} barSize={13}>
                                    {data.map((d) => (
                                        <Cell key={d.weekday} fill={SAVO_BLUE} fillOpacity={opacityFor(d.weekday)} />
                                    ))}
                                    <LabelList
                                        dataKey="avg"
                                        position="right"
                                        formatter={(v) => money(v, 0)}
                                        style={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                                    />
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="mt-2 space-y-1">
                        {[...data].sort((a, b) => b.avg - a.avg).slice(0, 2).map((d) => (
                            <p key={d.weekday} className="text-[11px] text-muted-foreground">
                                {d.label}: Ø <Money value={d.avg} /> an {d.days} {d.days === 1 ? 'Tag' : 'Tagen'}
                            </p>
                        ))}
                    </div>
                </>
            )}
        </Card>
    );
}