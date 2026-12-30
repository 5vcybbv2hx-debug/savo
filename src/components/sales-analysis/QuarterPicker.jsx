import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Quartalswahl: Jahr über Pfeile, Quartal über vier Chips.
 * Wert bleibt "yyyy-Qn".
 */
export default function QuarterPicker({ value, onChange }) {
    const [yearStr, quarterStr] = String(value).split('-Q');
    const year = Number(yearStr);
    const quarter = Number(quarterStr) || 1;

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentQuarter = Math.floor(now.getMonth() / 3) + 1;
    const atCurrent = year === currentYear && quarter === currentQuarter;

    const step = (delta) => {
        const next = quarter + delta;
        if (next < 1) onChange(`${year - 1}-Q4`);
        else if (next > 4) onChange(`${year + 1}-Q1`);
        else onChange(`${year}-Q${next}`);
    };

    return (
        <div className="rounded-2xl border border-border bg-card p-2.5">
            <div className="flex items-center gap-1.5">
                <button
                    type="button"
                    onClick={() => step(-1)}
                    aria-label="Vorheriges Quartal"
                    className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                >
                    <ChevronLeft className="w-5 h-5" />
                </button>
                <span className="flex-1 min-w-0 h-11 flex items-center justify-center text-[13.5px] font-semibold text-foreground">
                    Q{quarter} {year}
                </span>
                <button
                    type="button"
                    onClick={() => step(1)}
                    disabled={atCurrent}
                    aria-label="Nächstes Quartal"
                    className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-accent transition-colors disabled:opacity-25 disabled:pointer-events-none"
                >
                    <ChevronRight className="w-5 h-5" />
                </button>
            </div>

            <div className="mt-1.5 flex gap-1.5">
                {[1, 2, 3, 4].map((q) => (
                    <button
                        key={q}
                        type="button"
                        onClick={() => onChange(`${year}-Q${q}`)}
                        aria-pressed={quarter === q}
                        className={cn(
                            'h-11 flex-1 rounded-xl text-[13px] font-semibold transition-colors border',
                            quarter === q
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-surface text-muted-foreground border-transparent hover:text-foreground',
                        )}
                    >
                        Q{q}
                    </button>
                ))}
            </div>
        </div>
    );
}