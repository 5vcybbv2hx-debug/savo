/**
 * MonthPicker — smarte Monatsauswahl.
 *
 * Aufbau:
 *   ←  Dezember 2026  →      (Pfeile, Mitte öffnet die Langform)
 *   [Jun 26][Jul 26][Aug 26][Sep 26][Okt 26][Nov 26][Dez 26]   (letzte 6 Monate)
 *
 * Langform: Sheet mit den letzten 24 Monaten (nach Jahr gruppiert) + "Dieser Monat".
 * Der Wert bleibt weiterhin "yyyy-MM" im Datenfeld.
 *
 * Mit allowYear erscheint vor den Monats-Chips der Chip "2026 gesamt" — dann ist
 * der Wert "yyyy" (ganzes Jahr). Seiten ohne allowYear bleiben unverändert.
 */
import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Check, CalendarDays } from 'lucide-react';
import { format, addMonths, subMonths } from 'date-fns';
import { de } from 'date-fns/locale';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

const STORAGE_PREFIX = 'savo_month_';
const toDate = (value) => new Date(`${value}-01T00:00:00`);
export const currentMonthValue = () => format(new Date(), 'yyyy-MM');

/**
 * Monatswahl pro Seite gemerkt (localStorage), Standard = aktueller Monat.
 * Rückgabe wie useState: [value, setValue].
 */
export function useMonthSelection(pageKey, { allowYear = false } = {}) {
    const pattern = allowYear ? /^\d{4}(-\d{2})?$/ : /^\d{4}-\d{2}$/;
    const [month, setMonthState] = useState(() => {
        const now = currentMonthValue();
        try {
            const saved = localStorage.getItem(STORAGE_PREFIX + pageKey);
            if (saved && pattern.test(saved) && saved <= now) return saved;
        } catch {}
        return now;
    });

    const setMonth = (next) => {
        setMonthState(next);
        try { localStorage.setItem(STORAGE_PREFIX + pageKey, next); } catch {}
    };

    return [month, setMonth];
}

export default function MonthPicker({ value, onChange, className, allowYear = false }) {
    const [sheetOpen, setSheetOpen] = useState(false);
    const currentYear = new Date().getFullYear();
    const isYear = allowYear && /^\d{4}$/.test(value);
    const selected = isYear ? new Date(`${value}-01-01T00:00:00`) : toDate(value);
    const isCurrentMonth = value === currentMonthValue();
    const chipYear = String(selected.getFullYear());

    // Chips: die sechs Monate bis zum gewählten Monat (aktiver Chip ist immer dabei)
    const chips = useMemo(() => {
        const base = isYear
            ? (Number(value) === currentYear ? new Date() : new Date(`${value}-12-01T00:00:00`))
            : selected;
        return Array.from({ length: 6 }, (_, i) => format(subMonths(base, 5 - i), 'yyyy-MM'));
    }, [value, isYear]);

    // Langform: letzte 24 Monate ab heute, gewählter Zeitraum immer enthalten
    const sheetMonths = useMemo(() => {
        const now = new Date();
        const list = Array.from({ length: 24 }, (_, i) => format(subMonths(now, i), 'yyyy-MM'));
        const selectedMonth = isYear ? `${value}-12` : value;
        if (!list.includes(selectedMonth)) list.push(selectedMonth);
        return list.sort((a, b) => b.localeCompare(a));
    }, [value, sheetOpen, isYear]);

    const groups = useMemo(() => {
        const map = new Map();
        sheetMonths.forEach((m) => {
            const year = m.slice(0, 4);
            if (!map.has(year)) map.set(year, []);
            map.get(year).push(m);
        });
        return Array.from(map.entries());
    }, [sheetMonths]);

    const pick = (next) => { onChange(next); setSheetOpen(false); };

    return (
        <div className={cn('rounded-2xl border border-border bg-card p-2.5', className)}>
            {/* Kopf: Pfeile + Monatsname */}
            <div className="flex items-center gap-1.5">
                <button
                    type="button"
                    onClick={() => onChange(isYear ? String(Number(value) - 1) : format(subMonths(selected, 1), 'yyyy-MM'))}
                    aria-label={isYear ? 'Vorheriges Jahr' : 'Vorheriger Monat'}
                    className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                >
                    <ChevronLeft className="w-5 h-5" />
                </button>

                <button
                    type="button"
                    onClick={() => setSheetOpen(true)}
                    className="flex-1 min-w-0 h-11 flex items-center justify-center gap-1.5 rounded-xl hover:bg-accent/60 transition-colors"
                >
                    <span className="text-[13.5px] font-semibold text-foreground truncate">
                        {isYear ? `Ganzes Jahr ${value}` : format(selected, 'MMMM yyyy', { locale: de })}
                    </span>
                    <CalendarDays className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                </button>

                <button
                    type="button"
                    onClick={() => onChange(isYear ? String(Number(value) + 1) : format(addMonths(selected, 1), 'yyyy-MM'))}
                    disabled={isYear ? Number(value) >= currentYear : isCurrentMonth}
                    aria-label={isYear ? 'Nächstes Jahr' : 'Nächster Monat'}
                    className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-accent transition-colors disabled:opacity-25 disabled:pointer-events-none"
                >
                    <ChevronRight className="w-5 h-5" />
                </button>
            </div>

            {/* Chips der letzten sechs Monate */}
            <div className="mt-1.5 flex gap-1.5 overflow-x-auto scrollbar-hide">
                {allowYear && (
                    <button
                        type="button"
                        onClick={() => onChange(chipYear)}
                        aria-pressed={value === chipYear}
                        className={cn(
                            'h-11 shrink-0 px-3 rounded-xl text-[13px] font-semibold transition-colors border',
                            value === chipYear
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-surface text-muted-foreground border-transparent hover:text-foreground'
                        )}
                    >
                        {chipYear} gesamt
                    </button>
                )}
                {chips.map((m) => {
                    const active = m === value;
                    return (
                        <button
                            key={m}
                            type="button"
                            onClick={() => onChange(m)}
                            aria-pressed={active}
                            className={cn(
                                'h-11 shrink-0 px-3 rounded-xl text-[13px] font-semibold transition-colors border',
                                active
                                    ? 'bg-primary text-primary-foreground border-primary'
                                    : 'bg-surface text-muted-foreground border-transparent hover:text-foreground'
                            )}
                        >
                            {format(toDate(m), 'MMM yy', { locale: de })}
                        </button>
                    );
                })}
            </div>

            {/* Langform */}
            <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
                <SheetContent side="bottom" className="rounded-t-2xl max-h-[85vh] flex flex-col">
                    <SheetHeader className="border-b border-border pb-3">
                        <SheetTitle className="text-foreground">{allowYear ? 'Zeitraum wählen' : 'Monat wählen'}</SheetTitle>
                    </SheetHeader>

                    <div className="overflow-y-auto px-4 py-3">
                        <button
                            type="button"
                            onClick={() => pick(currentMonthValue())}
                            className="w-full h-11 rounded-xl bg-primary text-primary-foreground text-[13.5px] font-semibold mb-3"
                        >
                            Dieser Monat
                        </button>

                        {groups.map(([year, months]) => (
                            <div key={year} className="mb-3 last:mb-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-1 mb-1">
                                    {year}
                                </p>
                                <div className="space-y-1">
                                    {allowYear && (
                                        <button
                                            type="button"
                                            onClick={() => pick(year)}
                                            className={cn(
                                                'w-full h-11 flex items-center justify-between px-3 rounded-xl text-[13.5px] transition-colors',
                                                value === year
                                                    ? 'bg-primary/12 text-primary font-semibold'
                                                    : 'text-foreground hover:bg-accent'
                                            )}
                                        >
                                            <span>Ganzes Jahr {year}</span>
                                            {value === year && <Check className="w-4 h-4" />}
                                        </button>
                                    )}
                                    {months.map((m) => {
                                        const active = m === value;
                                        return (
                                            <button
                                                key={m}
                                                type="button"
                                                onClick={() => pick(m)}
                                                className={cn(
                                                    'w-full h-11 flex items-center justify-between px-3 rounded-xl text-[13.5px] transition-colors',
                                                    active
                                                        ? 'bg-primary/12 text-primary font-semibold'
                                                        : 'text-foreground hover:bg-accent'
                                                )}
                                            >
                                                <span>{format(toDate(m), 'MMMM yyyy', { locale: de })}</span>
                                                {active && <Check className="w-4 h-4" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                </SheetContent>
            </Sheet>
        </div>
    );
}