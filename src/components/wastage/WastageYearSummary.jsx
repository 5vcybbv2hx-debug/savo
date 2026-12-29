import React from 'react';
import { Card } from '@/components/ui/card';
import { wastageValue } from '@/lib/wastageCsv';

const TYPES = [
    { typeValue: 'Bruch',        icon: '💥' },
    { typeValue: 'Nachtwächter', icon: '🍺' },
    { typeValue: 'Verderb',      icon: '🦠' },
    { typeValue: 'Sonstiges',    icon: '📋' },
];

const fmtQty = (n) => n.toFixed(1).replace('.', ',');
const fmtEur = (n) => `${n.toFixed(2).replace('.', ',')} €`;

export default function WastageYearSummary({ items, priceByBarcode }) {
    const rows = TYPES.map(t => {
        const list = items.filter(i => i.type === t.typeValue);
        return {
            ...t,
            qty: list.reduce((sum, i) => sum + (parseFloat(i.quantity) || 0), 0),
            amount: list.reduce((sum, i) => sum + (wastageValue(i, priceByBarcode) ?? 0), 0),
        };
    });
    const total = rows.reduce((sum, r) => sum + r.amount, 0);

    return (
        <Card className="p-4 bg-card border-border mb-6">
            <h3 className="text-[13.5px] font-medium text-foreground mb-3">Jahressumme</h3>

            <div className="flex items-center gap-3 text-[11px] uppercase tracking-wide text-muted-foreground pb-1.5">
                <span className="flex-1">Art</span>
                <span className="w-20 text-right">Menge</span>
                <span className="w-24 text-right">Wert</span>
            </div>

            <div className="divide-y divide-border/60">
                {rows.map(row => (
                    <div key={row.typeValue} className="flex items-center gap-3 py-2 text-sm">
                        <span className="w-6 text-center shrink-0">{row.icon}</span>
                        <span className="flex-1 text-foreground truncate">{row.typeValue}</span>
                        <span className="w-20 text-right text-muted-foreground tabular-nums">{fmtQty(row.qty)}</span>
                        <span className="w-24 text-right text-foreground font-medium tabular-nums">{fmtEur(row.amount)}</span>
                    </div>
                ))}
            </div>

            <div className="flex items-center gap-3 pt-2.5 mt-1 border-t border-border text-sm">
                <span className="flex-1 font-semibold text-foreground">Gesamtwert</span>
                <span className="w-24 text-right font-semibold text-foreground tabular-nums">{fmtEur(total)}</span>
            </div>
        </Card>
    );
}