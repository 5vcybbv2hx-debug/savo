import React from 'react';
import { Card } from '@/components/ui/card';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
    MUTED_GREY, SAVO_BLUE, STATUS_WARN, fmtEUR, fmtEUR2, fmtPct,
} from '@/lib/monthlyAnalysis';

export default function PaymentDonut({ month }) {
    const slices = [
        { name: 'Karte', value: month.card, color: SAVO_BLUE },
        { name: 'Bar', value: month.cash, color: MUTED_GREY },
        { name: 'Sonstiges', value: month.other, color: STATUS_WARN },
    ].map((s) => ({ ...s, share: month.revenue ? (s.value / month.revenue) * 100 : 0 }));

    return (
        <Card className="p-4">
            <p className="card-head-title">Zahlarten</p>
            <p className="card-head-meta">Anteile am Monatsumsatz</p>

            <div className="relative h-44 mt-2">
                <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                        <Pie
                            data={slices.filter((s) => s.value > 0)}
                            dataKey="value"
                            nameKey="name"
                            innerRadius="58%"
                            outerRadius="84%"
                            paddingAngle={2}
                            stroke="none"
                        >
                            {slices.filter((s) => s.value > 0).map((s) => (
                                <Cell key={s.name} fill={s.color} />
                            ))}
                        </Pie>
                        <Tooltip
                            formatter={(v, n) => [fmtEUR2(v), n]}
                            contentStyle={{
                                backgroundColor: 'hsl(var(--card))',
                                border: '1px solid hsl(var(--border))',
                                borderRadius: 8,
                                fontSize: 12,
                            }}
                        />
                    </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <p className="text-[11.5px] text-muted-foreground leading-none">Gesamt</p>
                    <p className="text-[17px] font-semibold text-foreground tabular-nums mt-1">
                        {fmtEUR(month.revenue)}
                    </p>
                </div>
            </div>

            <div className="space-y-2 mt-3">
                {slices.map((s) => (
                    <div key={s.name} className="flex items-center gap-2 text-[12px]">
                        <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color }} />
                        <span className="text-foreground flex-1 truncate">{s.name}</span>
                        <span className="text-muted-foreground tabular-nums">{fmtPct(s.share)}</span>
                        <span className="text-foreground tabular-nums font-medium w-20 text-right">{fmtEUR2(s.value)}</span>
                    </div>
                ))}
            </div>
        </Card>
    );
}