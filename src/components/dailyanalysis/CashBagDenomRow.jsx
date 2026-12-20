import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { denomLabel, fmtEUR } from './cashBagDenoms';

/**
 * Eine Nennwert-Zeile: − / Stückzahl / + und der Zwischenbetrag rechts.
 */
export default function CashBagDenomRow({ value, count, onChange }) {
    const n = Number(count) || 0;

    return (
        <div className="flex items-center gap-2">
            <span className="w-12 shrink-0 text-[13px] font-semibold tabular-nums text-foreground">
                {denomLabel(value)}
            </span>
            <button
                type="button"
                onClick={() => onChange(Math.max(0, n - 1))}
                disabled={n === 0}
                aria-label={`${denomLabel(value)} ein Stück weniger`}
                className="w-11 h-11 shrink-0 rounded-xl border border-border bg-card flex items-center justify-center text-foreground disabled:opacity-40"
            >
                <Minus className="w-4 h-4" />
            </button>
            <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={n}
                onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 4)) || 0)}
                onFocus={(e) => e.target.select()}
                aria-label={`Stückzahl ${denomLabel(value)}`}
                className="w-14 h-11 shrink-0 rounded-xl border border-border bg-card text-center text-[15px] font-bold tabular-nums text-foreground"
            />
            <button
                type="button"
                onClick={() => onChange(n + 1)}
                aria-label={`${denomLabel(value)} ein Stück mehr`}
                className="w-11 h-11 shrink-0 rounded-xl border border-border bg-card flex items-center justify-center text-foreground"
            >
                <Plus className="w-4 h-4" />
            </button>
            <span className="ml-auto shrink-0 text-[13px] font-semibold tabular-nums text-foreground">
                {fmtEUR(value * n)}
            </span>
        </div>
    );
}