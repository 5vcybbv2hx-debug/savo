import React from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { round2, fmtEUR, fmtSigned } from './cashBagDenoms';
import { POUCH_BILLS, pouchSoll, pouchIst, pouchDiff, pouchDiffClass } from './cashPouch';

const BILL_FIELD = { 50: 'n50', 20: 'n20', 10: 'n10', 5: 'n5' };

/** Eine Zeile der Geldbeutel-Abrechnung: eine Person, eine Kasse. */
export default function CashPouchRow({ draft, onChange, onDelete }) {
    const soll = pouchSoll(draft.float_amount, draft.bar_revenue, draft.wage_paid);
    const ist = pouchIst(draft);
    const diff = pouchDiff(draft);
    const hours = draft.rate > 0 ? round2(draft.wage_exact / draft.rate) : null;

    const setBill = (field, value) => onChange({ [field]: value, is_counted: true });

    return (
        <div className="rounded-xl border border-border bg-surface/60 p-3 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{draft.employee_name || 'Ohne Namen'}</p>
                    <p className="text-[11px] text-muted-foreground">
                        {hours != null ? `${hours.toLocaleString('de-DE')} h · ` : ''}
                        Lohn exakt {fmtEUR(draft.wage_exact)}
                    </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                    <button
                        type="button"
                        onClick={() => onChange({ is_counted: !draft.is_counted })}
                        className={cn(
                            'chip border',
                            draft.is_counted
                                ? 'bg-status-ok/15 text-status-ok border-status-ok/30'
                                : 'bg-secondary text-muted-foreground border-border'
                        )}
                    >
                        {draft.is_counted ? '✓ Gezählt' : 'Nicht gezählt'}
                    </button>
                    {onDelete && (
                        <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="w-8 h-8 text-muted-foreground hover:text-status-danger"
                            onClick={onDelete}
                            title="Zeile entfernen"
                        >
                            <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                    )}
                </div>
            </div>

            <label className="block">
                <span className="text-[11px] text-muted-foreground">Kasse / Doc</span>
                <Input
                    value={draft.register_label || ''}
                    placeholder="z. B. 1855021334 · Doc 54"
                    onChange={(e) => onChange({ register_label: e.target.value })}
                    className="h-9 mt-0.5"
                />
            </label>

            <div className="grid grid-cols-2 gap-2">
                <label className="block">
                    <span className="text-[11px] text-muted-foreground">Bar-Umsatz €</span>
                    <Input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        value={draft.bar_revenue}
                        onChange={(e) => onChange({ bar_revenue: e.target.value })}
                        className="h-9 mt-0.5 text-right tabular-nums"
                    />
                </label>
                <label className="block">
                    <span className="text-[11px] text-muted-foreground">Lohn ausgezahlt €</span>
                    <Input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        value={draft.wage_paid}
                        onChange={(e) => onChange({ wage_paid: e.target.value })}
                        className="h-9 mt-0.5 text-right tabular-nums"
                    />
                </label>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-card border border-border px-2.5 py-1.5">
                <span className="text-[11px] text-muted-foreground">
                    Soll ({fmtEUR(draft.float_amount)} + Bar − Lohn)
                </span>
                <span className="text-sm font-semibold tabular-nums text-foreground shrink-0">{fmtEUR(soll)}</span>
            </div>

            <div>
                <p className="text-[11px] text-muted-foreground mb-1">Scheine — Münzen werden nicht gezählt</p>
                <div className="grid grid-cols-4 gap-1.5">
                    {POUCH_BILLS.map((bill) => (
                        <label key={bill} className="block">
                            <span className="block text-center text-[11px] text-muted-foreground">{bill} €</span>
                            <Input
                                type="number"
                                inputMode="numeric"
                                min="0"
                                step="1"
                                value={draft[BILL_FIELD[bill]]}
                                onChange={(e) => setBill(BILL_FIELD[bill], e.target.value)}
                                className="h-10 mt-0.5 text-center tabular-nums"
                            />
                        </label>
                    ))}
                </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-card border border-border px-2.5 py-1.5">
                <span className="text-[11px] text-muted-foreground">
                    Ist {draft.is_counted ? '' : '– noch nicht gezählt'}
                </span>
                <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                        {draft.is_counted ? fmtEUR(ist) : '—'}
                    </span>
                    <span className={cn('text-sm font-bold tabular-nums w-[86px] text-right', pouchDiffClass(diff))}>
                        {diff == null ? '—' : fmtSigned(diff)}
                    </span>
                </div>
            </div>

            <Input
                value={draft.note || ''}
                placeholder="Notiz"
                onChange={(e) => onChange({ note: e.target.value })}
                className="h-9"
            />
        </div>
    );
}