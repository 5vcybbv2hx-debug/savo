import React from 'react';
import { eurPrecise, dateDe, StatsCard, EmptyHint } from './format';

export default function SupplierComparison({ rows = [] }) {
    return (
        <StatsCard title="Lieferantenvergleich" subtitle="Artikel mit Käufen bei mehreren Lieferanten">
            {rows.length === 0 ? (
                <EmptyHint />
            ) : (
                <div className="space-y-3">
                    {rows.slice(0, 12).map(row => (
                        <div key={row.key} className="rounded-xl bg-surface p-3">
                            <div className="flex items-start justify-between gap-2">
                                <p className="text-[13.5px] font-medium text-foreground truncate">{row.name}</p>
                                {row.savings > 0 && (
                                    <p className="text-[11px] text-muted-foreground shrink-0 tabular-nums">
                                        bis {eurPrecise(row.savings)} günstiger
                                    </p>
                                )}
                            </div>
                            <div className="mt-2 space-y-1">
                                {row.suppliers.map(supplier => {
                                    const cheapest = supplier.supplier === row.cheapest.supplier;
                                    return (
                                        <div
                                            key={supplier.supplier}
                                            className={`flex items-center gap-2 rounded-lg px-2 py-1 text-[12px] ${cheapest ? 'bg-primary/10' : ''}`}
                                        >
                                            <span className={`flex-1 truncate ${cheapest ? 'text-primary font-medium' : 'text-foreground'}`}>
                                                {supplier.supplier}
                                            </span>
                                            <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                                                {dateDe(supplier.date)}
                                            </span>
                                            <span className={`w-[86px] text-right tabular-nums ${cheapest ? 'text-primary font-semibold' : 'text-foreground'}`}>
                                                {eurPrecise(supplier.price)}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </StatsCard>
    );
}