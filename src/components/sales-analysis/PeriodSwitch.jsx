import React from 'react';
import { cn } from '@/lib/utils';
import { PERIODS } from '@/lib/salesAnalysis';

export default function PeriodSwitch({ value, onChange }) {
    return (
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-surface">
            {PERIODS.map((p) => (
                <button
                    key={p.key}
                    type="button"
                    onClick={() => onChange(p.key)}
                    aria-pressed={value === p.key}
                    className={cn(
                        'h-8 rounded-lg text-[12px] font-medium transition-colors',
                        value === p.key
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:text-foreground',
                    )}
                >
                    {p.label}
                </button>
            ))}
        </div>
    );
}