import React from 'react';
import { Card } from '@/components/ui/card';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { MUTED_GREY, SAVO_BLUE, STATUS_WARN, fmtPct } from '@/lib/salesAnalysis';
import Money, { useMoneyText } from '@/components/money/Money';

const tooltipStyle = {
    backgroundColor: 'hsl(var(--card))',
    border: '1px solid hsl(var(--border))',
    borderRadius: 8,
    fontSize: 12,
};

export default function PaymentSplitCard({ period }) {
    const money = useMoneyText();
    const slices = [
        { name: 'Karte', value: period.card, color: SAVO_BLUE },
        { name: 'Bar', value: period.cash, color: MUTED_GREY },
        { name: 'Sonstiges', value: period.other, color: STATUS_WARN },
    ].map((s) => ({ ...s, share: period.revenue ? (s.value / period.revenue) * 100 : 0 }));

    const visible = slices.filter((s) => s.value > 0);

    return (
        <Card className="p-4">
            <p className="card-head-title">Zahlarten</p>
            <p className="card-head-meta">Anteile am Umsatz des Zeitraums</p>

            <div className="h-[176px] mt-2">
                {visible.length === 0 ? (
                    <div className="h-full flex items-center justify-center">
                        <p className="text-[12px] text-muted-foreground">Keine Zahlarten im Zeitraum.</p>
                    </div>
                ) : (
                    <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                            <Pie
                                data={visible}
                                dataKey="value"
                                nameKey="name"
                                innerRadius="58%"
                                outerRadius="84%"
                                paddingAngle={2}
                                stroke="none"
                            >
                                {visible.map((s) => (
                                    <Cell key={s.name} fill={s.color} />
                                ))}
                            </Pie>
                            <Tooltip
                                formatter={(v, n) => [money(v), n]}
                                contentStyle={tooltipStyle}
                            />
                        </PieChart>
                    </ResponsiveContainer>
                )}
            </div>

            <div className="space-y-2 mt-3">
                {slices.map((s) => (
                    <div key={s.name} className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: s.color }} />
                        <span className="text-[12px] text-foreground flex-1">{s.name}</span>
                        <span className="text-[12px] text-muted-foreground tabular-nums"><Money value={s.value} /></span>
                        <span className="text-[12px] font-medium text-foreground tabular-nums w-14 text-right">
                            {fmtPct(s.share)}
                        </span>
                    </div>
                ))}
            </div>
        </Card>
    );
}