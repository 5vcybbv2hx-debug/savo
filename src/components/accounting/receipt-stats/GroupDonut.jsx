import React from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { eur, TOOLTIP_STYLE, SERIES_COLORS, StatsCard, EmptyHint } from './format';

export default function GroupDonut({ data = [] }) {
    const total = data.reduce((sum, entry) => sum + entry.value, 0);

    return (
        <StatsCard title="Verteilung nach Warengruppe" subtitle="Wareneinsatz netto im Monat">
            {data.length === 0 ? (
                <EmptyHint />
            ) : (
                <>
                    <div className="relative">
                        <ResponsiveContainer width="100%" height={190}>
                            <PieChart>
                                <Pie
                                    data={data}
                                    dataKey="value"
                                    nameKey="name"
                                    innerRadius={52}
                                    outerRadius={78}
                                    paddingAngle={2}
                                    stroke="none"
                                >
                                    {data.map((entry, index) => (
                                        <Cell key={entry.name} fill={SERIES_COLORS[index % SERIES_COLORS.length]} />
                                    ))}
                                </Pie>
                                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={value => eur(value)} />
                            </PieChart>
                        </ResponsiveContainer>
                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                            <p className="text-[15px] font-semibold leading-none tabular-nums text-foreground">{eur(total)}</p>
                            <p className="mt-1 text-[10px] text-muted-foreground">gesamt</p>
                        </div>
                    </div>

                    <div className="mt-3 space-y-1.5">
                        {data.map((entry, index) => (
                            <div key={entry.name} className="flex items-center gap-2 text-[12px]">
                                <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ background: SERIES_COLORS[index % SERIES_COLORS.length] }}
                                />
                                <span className="flex-1 truncate text-foreground">{entry.name}</span>
                                <span className="tabular-nums text-muted-foreground">
                                    {total > 0 ? Math.round((entry.value / total) * 100) : 0} %
                                </span>
                                <span className="w-[86px] text-right tabular-nums text-foreground">{eur(entry.value)}</span>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </StatsCard>
    );
}