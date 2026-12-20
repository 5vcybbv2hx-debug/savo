import React from 'react';
import { Input } from "@/components/ui/input";
import { Minus, Plus } from 'lucide-react';
import { cn } from "@/lib/utils";

/**
 * Zeiteingabe mit Tastaturfeld, ±15-Minuten-Stepper und Schnellwahl-Chips.
 * `chips` kommt fertig als [{ label, minutes }] — die Zeit-Logik bleibt beim Aufrufer.
 */
export default function TimeInputWithChips({
    value,
    onChange,
    onBlur,
    onStep,
    onSelect,
    activeMinutes,
    chips = [],
    hasError = false,
    placeholder = '2130',
}) {
    return (
        <div className="space-y-2">
            <div className="flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => onStep(-15)}
                    title="15 Minuten zurück"
                    className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border border-border text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                >
                    <Minus className="w-4 h-4" />
                </button>
                <Input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={placeholder}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onBlur={onBlur}
                    aria-invalid={hasError}
                    className={cn('text-center tabular-nums', hasError && 'border-destructive')}
                />
                <button
                    type="button"
                    onClick={() => onStep(15)}
                    title="15 Minuten vor"
                    className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border border-border text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                >
                    <Plus className="w-4 h-4" />
                </button>
            </div>

            <div className="flex gap-1.5 overflow-x-auto scrollbar-hide -mx-0.5 px-0.5 py-0.5">
                {chips.map(chip => {
                    const isActive = activeMinutes !== null && activeMinutes === chip.minutes;
                    return (
                        <button
                            key={chip.label}
                            type="button"
                            onClick={() => onSelect(chip.minutes)}
                            aria-pressed={isActive}
                            className={cn(
                                'shrink-0 rounded-full border px-2.5 text-[11.5px] font-medium tabular-nums transition-colors min-h-[34px]',
                                isActive
                                    ? 'border-primary bg-primary/15 text-primary'
                                    : 'border-border text-muted-foreground hover:text-foreground hover:bg-secondary/60'
                            )}
                        >
                            {chip.label}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}