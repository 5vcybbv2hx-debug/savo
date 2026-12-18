import React from 'react';
import { eur, StatsCard, EmptyHint } from './format';

export default function DepositBalance({ data }) {
    const rows = data?.rows || [];
    const total = data?.total || { charges: 0, credits: 0, balance: 0 };

    return (
        <StatsCard title="Pfandsaldo" subtitle="Leergut-Belastungen und -Gutschriften je Lieferant">
            {rows.length === 0 ? (
                <EmptyHint />
            ) : (
                <div className="space-y-1">
                    <div className="hidden sm:grid grid-cols-[1fr_92px_92px_92px] gap-2 px-2 pb-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                        <span>Lieferant</span>
                        <span className="text-right">Belastung</span>
                        <span className="text-right">Gutschrift</span>
                        <span className="text-right">Saldo</span>
                    </div>

                    {rows.map(row => (
                        <div
                            key={row.supplier}
                            className="grid grid-cols-3 sm:grid-cols-[1fr_92px_92px_92px] gap-2 rounded-lg px-2 py-2 text-[12px] odd:bg-surface"
                        >
                            <span className="col-span-3 sm:col-span-1 truncate text-foreground">{row.supplier}</span>
                            <span className="text-right tabular-nums text-muted-foreground sm:text-foreground">{eur(row.charges)}</span>
                            <span className="text-right tabular-nums text-status-ok">{eur(row.credits)}</span>
                            <span className={`text-right tabular-nums font-semibold ${row.balance > 0 ? 'text-foreground' : 'text-status-ok'}`}>
                                {eur(row.balance)}
                            </span>
                        </div>
                    ))}

                    <div className="grid grid-cols-3 sm:grid-cols-[1fr_92px_92px_92px] gap-2 rounded-lg px-2 py-2 mt-1 border-t border-border text-[12px] font-semibold">
                        <span className="col-span-3 sm:col-span-1 text-foreground">Summe</span>
                        <span className="text-right tabular-nums text-foreground">{eur(total.charges)}</span>
                        <span className="text-right tabular-nums text-status-ok">{eur(total.credits)}</span>
                        <span className="text-right tabular-nums text-foreground">{eur(total.balance)}</span>
                    </div>
                </div>
            )}
        </StatsCard>
    );
}