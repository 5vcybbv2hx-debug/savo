import React from 'react';
import { Repeat, Euro } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { RECURRENCE_OPTIONS, WEEKDAYS, VISIBILITY_OPTIONS } from '@/lib/todoRecurrence';

function Chip({ active, onClick, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={cn(
                'px-3 py-1.5 rounded-full text-sm font-medium border transition-all active:scale-95',
                active ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:border-primary/50'
            )}
        >
            {children}
        </button>
    );
}

/**
 * Wiederholung, Zuverdienst und Sichtbarkeit einer Aufgabe.
 * Kein Foto- oder Nachweiszwang — nur Rhythmus, Vergütung und Zielgruppe.
 */
export default function TodoRecurrenceSection({ formData, set }) {
    const recurring = formData.recurrence && formData.recurrence !== 'keine';
    const weekly = formData.recurrence === 'wöchentlich' || formData.recurrence === 'zweiwöchentlich';
    const monthly = formData.recurrence === 'monatlich';

    return (
        <div className="space-y-3 rounded-xl border border-border p-3">
            <div className="flex items-center gap-2">
                <Repeat className="w-4 h-4 text-muted-foreground" />
                <Label className="text-sm font-semibold">Wiederholung</Label>
            </div>

            <div className="flex flex-wrap gap-2">
                {RECURRENCE_OPTIONS.map(opt => (
                    <Chip
                        key={opt.value}
                        active={formData.recurrence === opt.value}
                        onClick={() => set('recurrence', opt.value)}
                    >
                        {opt.label}
                    </Chip>
                ))}
            </div>

            {weekly && (
                <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Wochentag</Label>
                    <div className="flex flex-wrap gap-1.5">
                        {WEEKDAYS.map(day => (
                            <Chip
                                key={day}
                                active={formData.recurrence_weekday === day}
                                onClick={() => set('recurrence_weekday', formData.recurrence_weekday === day ? '' : day)}
                            >
                                {day.slice(0, 2)}
                            </Chip>
                        ))}
                    </div>
                </div>
            )}

            {monthly && (
                <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Tag im Monat</Label>
                    <Input
                        type="number"
                        min={1}
                        max={31}
                        value={formData.recurrence_day || ''}
                        onChange={e => set('recurrence_day', e.target.value === '' ? '' : Number(e.target.value))}
                        placeholder="z. B. 15"
                        className="h-11 w-28 text-base"
                    />
                </div>
            )}

            {recurring && (
                <p className="text-[11px] text-muted-foreground">
                    Nach dem Erledigen taucht die Aufgabe automatisch am nächsten Termin wieder auf.
                </p>
            )}

            {/* Zuverdienst */}
            <div className="flex items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2 min-w-0">
                    <Euro className="w-4 h-4 text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground">Zuverdienst</p>
                        <p className="text-[11px] text-muted-foreground">Bezahlte Aufgabe — Zeit läuft über die Stempeluhr</p>
                    </div>
                </div>
                <Switch
                    checked={!!formData.zuverdienst}
                    onCheckedChange={v => set('zuverdienst', v)}
                />
            </div>

            {formData.zuverdienst && (
                <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Stundensatz (€, leer = Mitarbeiter-Satz, sonst 16 €)</Label>
                    <Input
                        type="number"
                        min={0}
                        step="0.5"
                        value={formData.stundensatz ?? ''}
                        onChange={e => set('stundensatz', e.target.value === '' ? '' : Number(e.target.value))}
                        placeholder="16"
                        className="h-11 w-28 text-base"
                    />
                </div>
            )}

            {/* Sichtbarkeit */}
            <div className="space-y-1.5 pt-1">
                <Label className="text-xs text-muted-foreground">Sichtbar für</Label>
                <div className="flex flex-wrap gap-1.5">
                    {VISIBILITY_OPTIONS.map(opt => (
                        <Chip
                            key={opt.value}
                            active={formData.sichtbar_fuer === opt.value}
                            onClick={() => set('sichtbar_fuer', opt.value)}
                        >
                            {opt.label}
                        </Chip>
                    ))}
                </div>
            </div>
        </div>
    );
}