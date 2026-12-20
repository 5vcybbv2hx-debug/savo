import React from 'react';
import { Trash2, Save, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import CashBagDenomRow from './CashBagDenomRow';
import { BILLS, COINS, denomKey, bagTotal, round2, fmtEUR, fmtSigned, diffClass, kassenAbgabe, fehlbetrag } from './cashBagDenoms';

/**
 * Ein Geldbeutel: Name, Soll, Scheine, Münzen, Live-Summe, Speichern/Löschen.
 */
export default function CashBagEditor({ draft, index, saving, onChange, onSave, onDelete }) {
    const total = bagTotal(draft.counts);
    const target = round2(Number(draft.target_total) || 0);
    const diff = round2(total - target);
    const abgabe = kassenAbgabe(total, target);
    const fehl = total > 0 ? fehlbetrag(total, target) : 0;

    const setCount = (value, next) => onChange({
        counts: { ...draft.counts, [denomKey(value)]: next },
    });

    return (
        <div className="rounded-2xl border border-border bg-card p-3 space-y-3">
            <div className="flex items-center gap-2">
                <Input
                    value={draft.bag_label}
                    onChange={(e) => onChange({ bag_label: e.target.value })}
                    placeholder={`Beutel ${index + 1}`}
                    className="h-11 flex-1 font-semibold"
                />
                <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[11px] text-muted-foreground">Soll</span>
                    <Input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        value={draft.target_total}
                        onChange={(e) => onChange({ target_total: e.target.value })}
                        aria-label="Sollbetrag je Beutel"
                        className="h-11 w-[86px] text-right tabular-nums"
                    />
                </div>
            </div>

            <div className="rounded-xl bg-surface p-2.5 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-0.5">Scheine</p>
                {BILLS.map((value) => (
                    <CashBagDenomRow
                        key={value}
                        value={value}
                        count={draft.counts?.[denomKey(value)]}
                        onChange={(next) => setCount(value, next)}
                    />
                ))}
            </div>

            <div className="rounded-xl bg-surface p-2.5 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-0.5">Münzen</p>
                {COINS.map((value) => (
                    <CashBagDenomRow
                        key={value}
                        value={value}
                        count={draft.counts?.[denomKey(value)]}
                        onChange={(next) => setCount(value, next)}
                    />
                ))}
            </div>

            <div className="rounded-xl border border-primary/25 bg-primary/5 p-3">
                <div className="flex items-end justify-between gap-2">
                    <div className="min-w-0">
                        <p className="text-[11px] text-muted-foreground">Gezählt</p>
                        <p className="text-[26px] font-bold leading-none tabular-nums text-foreground">{fmtEUR(total)}</p>
                    </div>
                    <div className="text-right shrink-0">
                        <p className="text-[11px] text-muted-foreground">Soll</p>
                        <p className="text-[15px] font-semibold tabular-nums text-foreground">{fmtEUR(target)}</p>
                    </div>
                    <div className="text-right shrink-0">
                        <p className="text-[11px] text-muted-foreground">Differenz</p>
                        <p className={cn('text-[15px] font-bold tabular-nums', diffClass(diff))}>{fmtSigned(diff)}</p>
                    </div>
                </div>
            </div>

            {(abgabe > 0 || fehl > 0) && (
                <div className="space-y-1 px-0.5">
                    {abgabe > 0 && (
                        <div className="flex items-center justify-between text-[12px]">
                            <span className="text-muted-foreground">abzugeben an Kasse</span>
                            <span className="font-semibold tabular-nums text-status-ok">{fmtEUR(abgabe)}</span>
                        </div>
                    )}
                    {fehl > 0 && (
                        <div className="flex items-center justify-between text-[12px]">
                            <span className="text-muted-foreground">Fehlbetrag</span>
                            <span className="font-bold tabular-nums text-status-danger">{fmtEUR(fehl)}</span>
                        </div>
                    )}
                </div>
            )}

            <Input
                value={draft.notes || ''}
                onChange={(e) => onChange({ notes: e.target.value })}
                placeholder="Notiz (optional)"
                className="h-11"
            />

            <div className="flex gap-2">
                {draft.id && (
                    <Button
                        type="button"
                        variant="outline"
                        className="h-11 w-11 shrink-0 text-destructive"
                        onClick={onDelete}
                        title="Beutel löschen"
                        aria-label="Beutel löschen"
                    >
                        <Trash2 className="w-4 h-4" />
                    </Button>
                )}
                <Button type="button" className="flex-1 h-11 gap-1.5" onClick={onSave} disabled={saving}>
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    {draft.id ? 'Beutel aktualisieren' : 'Beutel speichern'}
                </Button>
            </div>
        </div>
    );
}