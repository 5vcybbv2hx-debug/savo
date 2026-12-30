import React from 'react';
import { cn } from '@/lib/utils';
import MonthPicker from '@/components/ui/MonthPicker';
import QuarterPicker from '@/components/sales-analysis/QuarterPicker';
import { RANGE_MODES, isoOf } from '@/lib/salesAnalysisRange';

const modeChip = (active) => cn(
    'h-8 shrink-0 px-3 rounded-lg text-[12px] font-medium transition-colors',
    active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
);

/**
 * Zeitraumwahl: Monat · Quartal · ganzes Jahr · frei (von–bis).
 * Die Auswahl gilt für alle Kacheln und die Artikelliste.
 */
export default function PeriodPicker({ selection, onChange }) {
    const today = isoOf(new Date());
    const set = (patch) => onChange({ ...selection, ...patch });

    return (
        <div className="space-y-2">
            <div className="flex gap-1 p-1 rounded-xl bg-surface overflow-x-auto scrollbar-hide">
                {RANGE_MODES.map((m) => (
                    <button
                        key={m.key}
                        type="button"
                        onClick={() => set({ mode: m.key })}
                        aria-pressed={selection.mode === m.key}
                        className={modeChip(selection.mode === m.key)}
                    >
                        {m.label}
                    </button>
                ))}
            </div>

            {selection.mode === 'month' && (
                <MonthPicker
                    value={selection.month}
                    onChange={(next) => (
                        /^\d{4}$/.test(next)
                            ? set({ mode: 'year', year: next })
                            : set({ month: next })
                    )}
                    allowYear
                />
            )}

            {selection.mode === 'year' && (
                <MonthPicker
                    value={selection.year}
                    onChange={(next) => (
                        /^\d{4}$/.test(next)
                            ? set({ year: next })
                            : set({ mode: 'month', month: next })
                    )}
                    allowYear
                />
            )}

            {selection.mode === 'quarter' && (
                <QuarterPicker
                    value={selection.quarter}
                    onChange={(next) => set({ quarter: next })}
                />
            )}

            {selection.mode === 'free' && (
                <div className="rounded-2xl border border-border bg-card p-2.5 flex items-center gap-2">
                    <label className="flex-1 min-w-0">
                        <span className="block text-[11px] text-muted-foreground mb-1 px-1">von</span>
                        <input
                            type="date"
                            value={selection.from}
                            max={selection.to || today}
                            onChange={(e) => set({ from: e.target.value })}
                            className="w-full h-11 rounded-xl bg-surface border border-transparent px-3 text-[13px] text-foreground focus:outline-none focus:border-primary/40"
                        />
                    </label>
                    <label className="flex-1 min-w-0">
                        <span className="block text-[11px] text-muted-foreground mb-1 px-1">bis</span>
                        <input
                            type="date"
                            value={selection.to}
                            min={selection.from}
                            max={today}
                            onChange={(e) => set({ to: e.target.value })}
                            className="w-full h-11 rounded-xl bg-surface border border-transparent px-3 text-[13px] text-foreground focus:outline-none focus:border-primary/40"
                        />
                    </label>
                </div>
            )}
        </div>
    );
}