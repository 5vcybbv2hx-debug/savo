import React from 'react';
import { Link2, X } from 'lucide-react';
import { eur, qty, dateDe, StatsCard } from './format';

export default function OpenMatching({ lines = [], onAssign, onMarkNotOurs, pending }) {
    return (
        <StatsCard
            title="Offene Zuordnung"
            subtitle={lines.length > 0 ? `${lines.length} Positionen ohne Artikel` : 'Alle Positionen sind zugeordnet'}
        >
            {lines.length === 0 ? (
                <p className="py-6 text-center text-[12px] text-muted-foreground">Nichts offen</p>
            ) : (
                <div className="space-y-1">
                    {lines.slice(0, 40).map(line => (
                        <div
                            key={line.id}
                            className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_140px_96px_auto] items-center gap-2 rounded-lg px-2 py-2 odd:bg-surface"
                        >
                            <div className="min-w-0">
                                <p className="text-[13.5px] text-foreground truncate">{line.description || 'Ohne Bezeichnung'}</p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                    {line.supplier_name || 'Ohne Lieferant'} · {dateDe(line.receipt_date)}
                                    {line.group ? ` · ${line.group}` : ''}
                                </p>
                            </div>
                            <p className="hidden sm:block text-[11px] text-muted-foreground truncate">
                                {qty(line.quantity)} {line.unit || 'Stück'}
                                {line.unit_size > 0 ? ` · ${line.unit_size} je Gebinde` : ''}
                            </p>
                            <p className="hidden sm:block text-right text-[12px] tabular-nums text-foreground">{eur(line.line_net)}</p>
                            <div className="flex items-center gap-1 justify-end">
                                <button
                                    onClick={() => onAssign(line)}
                                    disabled={pending}
                                    className="h-8 px-2.5 rounded-lg bg-primary/10 text-primary text-[11.5px] font-medium inline-flex items-center gap-1 disabled:opacity-50"
                                >
                                    <Link2 className="w-3.5 h-3.5" /> Artikel zuordnen
                                </button>
                                <button
                                    onClick={() => onMarkNotOurs(line)}
                                    disabled={pending}
                                    title="nicht unser Artikel"
                                    className="w-8 h-8 rounded-lg border border-border text-muted-foreground inline-flex items-center justify-center hover:text-foreground disabled:opacity-50"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>
                    ))}
                    {lines.length > 40 && (
                        <p className="pt-2 text-center text-[11px] text-muted-foreground">
                            {lines.length - 40} weitere Positionen
                        </p>
                    )}
                </div>
            )}
        </StatsCard>
    );
}