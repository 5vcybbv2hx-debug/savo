import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { WEEKDAY_SHORT, fmtEUR2, fmtNum, fmtPct } from '@/lib/monthlyAnalysis';

const COLUMNS = [
    { key: 'iso', label: 'Datum', align: 'left', format: (r) => `${r.day}.${r.iso.slice(5, 7)}.` },
    { key: 'weekday', label: 'Tag', align: 'left', format: (r) => WEEKDAY_SHORT[r.weekday] },
    { key: 'cash', label: 'Bar', align: 'right', format: (r) => fmtEUR2(r.cash) },
    { key: 'card', label: 'Karte', align: 'right', format: (r) => fmtEUR2(r.card) },
    { key: 'other', label: 'Sonst.', align: 'right', format: (r) => fmtEUR2(r.other) },
    { key: 'total', label: 'Gesamt', align: 'right', format: (r) => fmtEUR2(r.total) },
    { key: 'hours', label: 'Personal h', align: 'right', format: (r) => fmtNum(r.hours) },
    { key: 'laborCost', label: 'Personalkosten', align: 'right', format: (r) => fmtEUR2(r.laborCost) },
    { key: 'quote', label: 'Quote', align: 'right', format: (r) => fmtPct(r.quote) },
];

export default function DailyTable({ month }) {
    const [sort, setSort] = useState({ key: 'iso', dir: 'asc' });

    const rows = useMemo(() => {
        const sorted = [...month.rows].sort((a, b) => {
            const av = a[sort.key];
            const bv = b[sort.key];
            if (typeof av === 'string') return av.localeCompare(bv);
            return av - bv;
        });
        return sort.dir === 'desc' ? sorted.reverse() : sorted;
    }, [month.rows, sort]);

    const toggle = (key) => setSort((s) => (
        s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }
    ));

    const totals = month.rows.reduce((acc, r) => ({
        cash: acc.cash + r.cash,
        card: acc.card + r.card,
        other: acc.other + r.other,
        total: acc.total + r.total,
    }), { cash: 0, card: 0, other: 0, total: 0 });

    return (
        <Card className="p-4">
            <div className="card-head mb-3">
                <div>
                    <p className="card-head-title">Tage im Detail</p>
                    <p className="card-head-meta">Spaltenkopf antippen zum Sortieren</p>
                </div>
            </div>
            <div className="overflow-x-auto -mx-1">
                <table className="w-full text-[12px] min-w-[640px]">
                    <thead>
                        <tr className="border-b border-border">
                            {COLUMNS.map((c) => (
                                <th
                                    key={c.key}
                                    onClick={() => toggle(c.key)}
                                    className={cn(
                                        'py-2 px-1.5 font-medium text-muted-foreground select-none cursor-pointer whitespace-nowrap',
                                        c.align === 'right' ? 'text-right' : 'text-left',
                                    )}
                                >
                                    <span className="inline-flex items-center gap-1">
                                        {c.label}
                                        {sort.key === c.key
                                            ? (sort.dir === 'asc'
                                                ? <ArrowUp className="w-3 h-3" />
                                                : <ArrowDown className="w-3 h-3" />)
                                            : <ChevronsUpDown className="w-3 h-3 opacity-30" />}
                                    </span>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((r) => (
                            <tr key={r.iso} className="border-b border-border/50">
                                {COLUMNS.map((c) => (
                                    <td
                                        key={c.key}
                                        className={cn(
                                            'py-1.5 px-1.5 tabular-nums whitespace-nowrap',
                                            c.align === 'right' ? 'text-right' : 'text-left',
                                            c.key === 'total' ? 'text-foreground font-medium' : 'text-muted-foreground',
                                        )}
                                    >
                                        {c.format(r)}
                                    </td>
                                ))}
                            </tr>
                        ))}
                        {rows.length === 0 && (
                            <tr>
                                <td colSpan={COLUMNS.length} className="py-6 text-center text-muted-foreground">
                                    Keine Umsatzdaten in diesem Monat.
                                </td>
                            </tr>
                        )}
                    </tbody>
                    <tfoot>
                        <tr className="border-t border-border">
                            <td className="py-2 px-1.5 text-foreground font-medium" colSpan={2}>
                                Summe · {month.openingDays} Tage
                            </td>
                            <td className="py-2 px-1.5 text-right tabular-nums text-foreground">{fmtEUR2(totals.cash)}</td>
                            <td className="py-2 px-1.5 text-right tabular-nums text-foreground">{fmtEUR2(totals.card)}</td>
                            <td className="py-2 px-1.5 text-right tabular-nums text-foreground">{fmtEUR2(totals.other)}</td>
                            <td className="py-2 px-1.5 text-right tabular-nums text-foreground font-semibold">{fmtEUR2(totals.total)}</td>
                            <td className="py-2 px-1.5 text-right tabular-nums text-foreground">{fmtNum(month.laborHours)}</td>
                            <td className="py-2 px-1.5 text-right tabular-nums text-foreground">{fmtEUR2(month.laborCost)}</td>
                            <td className="py-2 px-1.5 text-right tabular-nums text-foreground">
                                {fmtPct(month.laborQuote)}
                            </td>
                        </tr>
                    </tfoot>
                </table>
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">
                Personal in der Summenzeile = alle Monatsstunden, auch an Tagen ohne Umsatz.
            </p>
        </Card>
    );
}