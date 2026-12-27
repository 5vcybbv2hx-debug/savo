/**
 * WheelDatePicker
 * Datumsauswahl über drei Räder (Tag · Monat · Jahr).
 * Wert intern ISO (JJJJ-MM-TT), Anzeige TT.MM.JJJJ.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarDays } from 'lucide-react';
import { cn } from '@/lib/utils';

const ITEM_H = 44;              // große Touchflächen
const VISIBLE_ROWS = 5;
const PAD = (ITEM_H * (VISIBLE_ROWS - 1)) / 2;

const MONTHS = [
    'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
    'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

const pad2 = (n) => String(n).padStart(2, '0');
const daysInMonth = (year, monthIndex) => new Date(year, monthIndex + 1, 0).getDate();

function parseISO(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    if (month < 0 || month > 11) return null;
    if (day < 1 || day > daysInMonth(year, month)) return null;
    return { year, month, day };
}

export function formatWheelDate(value) {
    const parts = parseISO(value);
    return parts ? `${pad2(parts.day)}.${pad2(parts.month + 1)}.${parts.year}` : '';
}

function todayParts() {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

/** Ein Rad: scrollbar, schnappt auf die Zeile, Pfeiltasten + Klick. */
function WheelColumn({ items, index, onChange, ariaLabel, className }) {
    const ref = useRef(null);

    // Position setzen, wenn der Wert von außen kommt (Öffnen, Pfeiltasten, Heute)
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const target = index * ITEM_H;
        if (Math.abs(el.scrollTop - target) > ITEM_H * 0.6) {
            el.scrollTop = target;
        }
    }, [index]);

    const handleScroll = () => {
        const el = ref.current;
        if (!el) return;
        const next = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_H)));
        if (next !== index) onChange(next);
    };

    const scrollToIndex = (i) => {
        const el = ref.current;
        if (el) el.scrollTo({ top: i * ITEM_H, behavior: 'smooth' });
    };

    const handleKeyDown = (event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        const next = Math.max(0, Math.min(items.length - 1, index + (event.key === 'ArrowUp' ? -1 : 1)));
        if (next === index) return;
        onChange(next);
        scrollToIndex(next);
    };

    return (
        <div className={cn('relative', className)}>
            <div
                ref={ref}
                role="listbox"
                aria-label={ariaLabel}
                tabIndex={0}
                onScroll={handleScroll}
                onKeyDown={handleKeyDown}
                className="scrollbar-hide h-[220px] snap-y snap-mandatory overflow-y-scroll outline-none"
                style={{ paddingTop: PAD, paddingBottom: PAD }}
            >
                {items.map((item, i) => {
                    const distance = Math.abs(i - index);
                    return (
                        <div
                            key={item.key}
                            role="option"
                            aria-selected={i === index}
                            onClick={() => { onChange(i); scrollToIndex(i); }}
                            style={{ height: ITEM_H }}
                            className={cn(
                                'flex cursor-pointer select-none snap-center items-center justify-center px-1 transition-all',
                                distance === 0 && 'text-[19px] font-bold text-primary',
                                distance === 1 && 'text-[14px] font-medium text-muted-foreground',
                                distance > 1 && 'text-[13px] text-muted-foreground/40',
                            )}
                        >
                            <span className="truncate">{item.label}</span>
                        </div>
                    );
                })}
            </div>

            {/* Auswahlband */}
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-11 -translate-y-1/2 rounded-2xl border border-primary/30 bg-primary/10" />
        </div>
    );
}

export default function WheelDatePicker({
    value,
    onChange,
    minYear = 1900,
    maxYear = new Date().getFullYear(),
    placeholder = 'Datum wählen',
    disabled = false,
    className,
}) {
    const [open, setOpen] = useState(false);
    const [parts, setParts] = useState(() => parseISO(value) || todayParts());
    const [yearDraft, setYearDraft] = useState(() => String((parseISO(value) || todayParts()).year));

    const days = useMemo(() => {
        const count = daysInMonth(parts.year, parts.month);
        return Array.from({ length: count }, (_, i) => ({ key: i + 1, label: String(i + 1) }));
    }, [parts.year, parts.month]);

    const months = useMemo(() => MONTHS.map((name) => ({ key: name, label: name })), []);

    const years = useMemo(() => {
        const list = [];
        for (let y = minYear; y <= maxYear; y += 1) list.push({ key: y, label: String(y) });
        return list;
    }, [minYear, maxYear]);

    // Öffnet mit dem vorhandenen Wert, sonst mit Heute
    useEffect(() => {
        if (!open) return;
        const start = parseISO(value) || todayParts();
        const year = Math.min(maxYear, Math.max(minYear, start.year));
        const day = Math.min(start.day, daysInMonth(year, start.month));
        setParts({ year, month: start.month, day });
        setYearDraft(String(year));
    }, [open]);

    const setYear = (year) => {
        const next = Math.min(maxYear, Math.max(minYear, year));
        setParts((prev) => ({ ...prev, year: next, day: Math.min(prev.day, daysInMonth(next, prev.month)) }));
        setYearDraft(String(next));
    };

    const setMonth = (month) => {
        setParts((prev) => ({ ...prev, month, day: Math.min(prev.day, daysInMonth(prev.year, month)) }));
    };

    const setDay = (day) => {
        setParts((prev) => ({ ...prev, day: Math.min(day, daysInMonth(prev.year, prev.month)) }));
    };

    const commitYearDraft = () => {
        const parsed = Number(yearDraft);
        if (!yearDraft || Number.isNaN(parsed)) {
            setYearDraft(String(parts.year));
            return;
        }
        setYear(parsed);
    };

    const pickToday = () => {
        const today = todayParts();
        const year = Math.min(maxYear, Math.max(minYear, today.year));
        setParts({ year, month: today.month, day: Math.min(today.day, daysInMonth(year, today.month)) });
        setYearDraft(String(year));
    };

    const apply = () => {
        onChange(`${parts.year}-${pad2(parts.month + 1)}-${pad2(parts.day)}`);
        setOpen(false);
    };

    const display = formatWheelDate(value);

    return (
        <>
            <button
                type="button"
                disabled={disabled}
                onClick={() => setOpen(true)}
                className={cn(
                    'flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-input bg-background px-3 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                    className,
                )}
            >
                <span className={display ? 'text-foreground' : 'text-muted-foreground'}>
                    {display || placeholder}
                </span>
                <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-md rounded-2xl">
                    <DialogHeader>
                        <DialogTitle>Datum wählen</DialogTitle>
                    </DialogHeader>

                    <div className="flex items-stretch gap-1">
                        <WheelColumn
                            items={days}
                            index={parts.day - 1}
                            onChange={(i) => setDay(i + 1)}
                            ariaLabel="Tag"
                            className="w-[68px] shrink-0"
                        />
                        <WheelColumn
                            items={months}
                            index={parts.month}
                            onChange={setMonth}
                            ariaLabel="Monat"
                            className="min-w-0 flex-1"
                        />
                        <WheelColumn
                            items={years}
                            index={parts.year - minYear}
                            onChange={(i) => setYear(minYear + i)}
                            ariaLabel="Jahr"
                            className="w-[84px] shrink-0"
                        />
                    </div>

                    <div className="flex items-center justify-center gap-2">
                        <span className="text-[11.5px] text-muted-foreground">Jahr eingeben</span>
                        <Input
                            inputMode="numeric"
                            value={yearDraft}
                            onChange={(e) => setYearDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                            onBlur={commitYearDraft}
                            onKeyDown={(e) => {
                                if (e.key !== 'Enter') return;
                                e.preventDefault();
                                commitYearDraft();
                            }}
                            className="h-9 w-20 text-center"
                            aria-label="Jahr eingeben"
                        />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                        <Button type="button" variant="outline" className="h-11" onClick={pickToday}>
                            Heute
                        </Button>
                        <div className="flex items-center gap-2">
                            <Button type="button" variant="ghost" className="h-11" onClick={() => setOpen(false)}>
                                Abbrechen
                            </Button>
                            <Button type="button" className="h-11" onClick={apply}>
                                Übernehmen
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}