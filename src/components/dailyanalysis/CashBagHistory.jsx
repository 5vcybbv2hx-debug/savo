import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { History } from 'lucide-react';
import { cn } from '@/lib/utils';
import { round2, fmtEUR, fmtSigned, diffClass, DEFAULT_TARGET, sollNachLohn } from './cashBagDenoms';

const asArray = (res) => (Array.isArray(res) ? res : (res?.items ?? []));

const fmtDay = (iso) => {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${d}.${m}.${y}`;
};

/**
 * Kleine Verlaufsliste: letzte Tage mit Anzahl Beutel, Summe Ist und Summe Differenz.
 */
export default function CashBagHistory({ excludeDate }) {
    const { data = [] } = useQuery({
        queryKey: ['cash-bag-history', excludeDate],
        queryFn: async () => {
            const rows = asArray(await base44.entities.CashBagCount.list({ sort: '-date', limit: 300 }));
            const byDate = new Map();
            rows.forEach((row) => {
                if (!row.date || row.date === excludeDate) return;
                const entry = byDate.get(row.date) || { date: row.date, bags: 0, ist: 0, diff: 0 };
                entry.bags += 1;
                entry.ist += Number(row.total) || 0;
                // Differenz immer gegen das um die Lohnentnahme bereinigte Soll.
                entry.diff += round2(
                    (Number(row.total) || 0) - sollNachLohn(row.target_total ?? DEFAULT_TARGET, row.lohn_entnommen)
                );
                byDate.set(row.date, entry);
            });
            return [...byDate.values()]
                .sort((a, b) => b.date.localeCompare(a.date))
                .slice(0, 7)
                .map((entry) => ({ ...entry, ist: round2(entry.ist), diff: round2(entry.diff) }));
        },
        staleTime: 60 * 1000,
    });

    if (data.length === 0) return null;

    return (
        <div className="pt-2 border-t border-border space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" /> Verlauf
            </p>
            {data.map((entry) => (
                <div key={entry.date} className="flex items-center gap-2 text-[12px] py-0.5">
                    <span className="tabular-nums text-muted-foreground">{fmtDay(entry.date)}</span>
                    <span className="text-muted-foreground">{entry.bags} Beutel</span>
                    <span className="ml-auto font-semibold tabular-nums text-foreground">{fmtEUR(entry.ist)}</span>
                    <span className={cn('w-[78px] text-right font-bold tabular-nums', diffClass(entry.diff))}>
                        {fmtSigned(entry.diff)}
                    </span>
                </div>
            ))}
        </div>
    );
}