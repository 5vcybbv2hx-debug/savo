import React, { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertTriangle, CheckCircle2, CalendarClock } from 'lucide-react';
import { conflictTitle, describeDuplicate, findSaveConflicts, isHardBlock } from '@/lib/timeEntryDuplicates';
import { cleanEmployeeName, employeeNameOf } from '@/lib/employeeName';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { haptics } from "@/components/utils/haptics";
import TimeInputWithChips from "@/components/timetracking/TimeInputWithChips";
import { cn } from "@/lib/utils";

// Zeiteingabe: akzeptiert "2130", "21:30", "930" und "9:30".
// Liefert Minuten seit Mitternacht — oder null, wenn die Eingabe unbrauchbar ist.
const parseTimeInput = (raw) => {
    const text = String(raw ?? '').trim();
    if (!text) return null;

    // Mit Trennzeichen: "21:30", "9:30", "21.30"
    if (text.includes(':') || text.includes('.')) {
        const match = text.match(/^(\d{1,2})[:.](\d{1,2})$/);
        if (!match) return null;
        const hours = Number(match[1]);
        const minutes = Number(match[2]);
        if (hours > 23 || minutes > 59) return null;
        return hours * 60 + minutes;
    }

    // Reine Ziffern: "930" → 09:30, "2130" → 21:30
    const digits = text.replace(/\D/g, '');
    if (digits.length !== 3 && digits.length !== 4) return null;
    const hours = Number(digits.slice(0, digits.length - 2));
    const minutes = Number(digits.slice(-2));
    if (hours > 23 || minutes > 59) return null;
    return hours * 60 + minutes;
};

const minutesToTime = (minutes) =>
    `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// Arbeitszeit in Minuten. Endzeit vor Startzeit = Folgetag (21:30–05:00 = 450 Min).
const workedMinutesOf = (startMinutes, endMinutes, breakMinutes = 0) => {
    if (startMinutes === null || endMinutes === null) return 0;
    let span = endMinutes - startMinutes;
    if (span < 0) span += 24 * 60;
    return Math.max(0, span - Math.max(0, Number(breakMinutes) || 0));
};

// Gesetzliche Pause (§4 ArbZG): über 6 h → 30 Min, über 9 h → 45 Min.
const legalBreakFor = (minutes) => {
    if (minutes > 9 * 60) return 45;
    if (minutes > 6 * 60) return 30;
    return 0;
};

// Schnellwahl: die Zeiten, die im Betrieb praktisch immer gebraucht werden.
const TIME_CHIPS = ['17:00', '18:00', '19:00', '19:30', '20:00', '21:00', '21:30', '22:00', '04:00', '05:00', '06:00'];
const BREAK_CHIPS = [0, 15, 30, 45];

const timeLabel = (minutes) => (minutes === null ? '—' : minutesToTime(minutes));

export default function TimeEntryModal({ open, onClose, entry, currentEmployee, allEmployees, isManager, onSave, existingEntries = [] }) {
    // Dubletten-Warnung vor dem Speichern
    const [conflicts, setConflicts] = useState(null);
    const [pendingData, setPendingData] = useState(null);
    // Sichtbare Fehlermeldung je Feld — nie stilles Nichtstun
    const [errors, setErrors] = useState({});
    // Pause: einmal selbst geändert → nie wieder automatisch überschreiben
    const [breakTouched, setBreakTouched] = useState(false);
    const [autoBreak, setAutoBreak] = useState(0);
    // Rohe Eingabe der Zeitfelder (Anzeige) — erst beim Speichern/Verlassen zu HH:MM
    const [startText, setStartText] = useState('');
    const [endText, setEndText] = useState('');
    const [formData, setFormData] = useState({
        employee_id: '',
        employee_name: '',
        date: format(new Date(), 'yyyy-MM-dd'),
        start_time: '',
        end_time: '',
        break_minutes: 0,
        notes: '',
        status: 'entwurf'
    });

    useEffect(() => {
        // Bestehender Eintrag: gespeicherte Pause nie automatisch ändern
        setBreakTouched(!!entry);
        setAutoBreak(0);
        setErrors({});
        if (entry) {
            setFormData({
                employee_id: entry.employee_id || '',
                employee_name: entry.employee_name || '',
                date: entry.date || format(new Date(), 'yyyy-MM-dd'),
                start_time: entry.start_time || '',
                end_time: entry.end_time || '',
                break_minutes: entry.break_minutes || 0,
                notes: entry.notes || '',
                status: entry.status || 'entwurf'
            });
            setStartText(entry.start_time || '');
            setEndText(entry.end_time || '');
        } else if (currentEmployee) {
            setFormData({
                employee_id: currentEmployee.id,
                employee_name: currentEmployee.name,
                date: format(new Date(), 'yyyy-MM-dd'),
                start_time: '',
                end_time: '',
                break_minutes: 0,
                notes: '',
                status: 'entwurf'
            });
            setStartText('');
            setEndText('');
        }
    }, [entry, currentEmployee, open]);

    // Geplante Schicht des Tages (für "Aus Schicht übernehmen")
    const { data: plannedShift = null } = useQuery({
        queryKey: ['shift-for-time-entry', formData.employee_id, formData.date],
        queryFn: async () => {
            const list = await base44.entities.Shift.filter(
                { employee_id: formData.employee_id, date: formData.date },
                '-created_date',
                10
            );
            return (list || []).find(s => s.start_time && s.end_time && s.status !== 'storniert') || null;
        },
        enabled: open && !!formData.employee_id && !!formData.date,
        staleTime: 60_000,
    });

    // ── Zeiten in Minuten (numerisch, nie als Text) ─────────────────────────
    // Endzeit vor Startzeit ist eine Nachtschicht (21:30–05:00 = 450 Min) und
    // blockiert nie.
    const startMinutes = parseTimeInput(startText);
    const endMinutes = parseTimeInput(endText);
    const breakMinutes = Math.max(0, Number(formData.break_minutes) || 0);
    const isOvernight = startMinutes !== null && endMinutes !== null && endMinutes < startMinutes;
    const workedMinutes = workedMinutesOf(startMinutes, endMinutes, breakMinutes);
    const totalHours = workedMinutes / 60;
    // Fertige Chip-Optionen für die Schnellwahl (Start und Ende nutzen dieselben Zeiten).
    const chipOptions = TIME_CHIPS.map(label => ({ label, minutes: parseTimeInput(label) }));

    // Pausenvorschlag nur, solange die Pause nicht selbst gesetzt wurde.
    const applyBreakSuggestion = (nextStart, nextEnd) => {
        if (breakTouched || nextStart === null || nextEnd === null) return;
        const suggested = legalBreakFor(workedMinutesOf(nextStart, nextEnd, 0));
        setAutoBreak(suggested);
        setFormData(prev => ({ ...prev, break_minutes: suggested }));
    };

    // Setzt eine Zeit direkt (Chip oder Stepper) und normalisiert sie zu HH:MM.
    const setTimeField = (field, minutes) => {
        const text = minutesToTime(((minutes % 1440) + 1440) % 1440);
        if (field === 'start_time') setStartText(text);
        else setEndText(text);
        setErrors(prev => ({ ...prev, [field]: undefined }));
        applyBreakSuggestion(
            field === 'start_time' ? parseTimeInput(text) : startMinutes,
            field === 'end_time' ? parseTimeInput(text) : endMinutes
        );
    };

    // ±15 Minuten; ist das Feld leer, startet es bei der geplanten Schicht bzw. 00:00.
    const stepTime = (field, delta) => {
        const current = field === 'start_time' ? startMinutes : endMinutes;
        const shiftMinutes = plannedShift ? parseTimeInput(field === 'start_time' ? plannedShift.start_time : plannedShift.end_time) : null;
        const base = current !== null ? current : (shiftMinutes !== null ? shiftMinutes : 0);
        setTimeField(field, base + delta);
    };

    // Die Eingabe bleibt beim Tippen unverändert — erst beim Verlassen wird sie zu HH:MM.
    const normalizeTime = (field) => {
        const text = field === 'start_time' ? startText : endText;
        const minutes = parseTimeInput(text);
        if (minutes === null) return;
        const formatted = minutesToTime(minutes);
        if (field === 'start_time') setStartText(formatted);
        else setEndText(formatted);
    };

    // Zeiteingabe per Tastatur: "2130" und "21:30" werden beide zu 21:30.
    const updateTime = (field, raw) => {
        if (field === 'start_time') setStartText(raw);
        else setEndText(raw);
        setErrors(prev => ({ ...prev, [field]: undefined }));
        applyBreakSuggestion(
            field === 'start_time' ? parseTimeInput(raw) : startMinutes,
            field === 'end_time' ? parseTimeInput(raw) : endMinutes
        );
    };

    const applyShiftTimes = () => {
        if (!plannedShift) return;
        const start = parseTimeInput(plannedShift.start_time);
        const end = parseTimeInput(plannedShift.end_time);
        if (start === null || end === null) return;
        setStartText(minutesToTime(start));
        setEndText(minutesToTime(end));
        setErrors({});
        haptics.selection?.();
        applyBreakSuggestion(start, end);
    };

    const setBreak = (value) => {
        setBreakTouched(true);
        setAutoBreak(0);
        setFormData(prev => ({ ...prev, break_minutes: value }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();

        // Jede Ablehnung wird am Feld sichtbar — kein stilles Nichtstun.
        const nextErrors = {};
        if (!formData.employee_id) nextErrors.employee_id = 'Bitte einen Mitarbeiter wählen.';
        if (!formData.date) nextErrors.date = 'Bitte das Startdatum der Schicht angeben.';
        if (startMinutes === null) nextErrors.start_time = 'Bitte eine gültige Startzeit eingeben (z. B. 2130 oder 21:30).';
        if (endMinutes === null) nextErrors.end_time = 'Bitte eine gültige Endzeit eingeben (z. B. 0500 oder 05:00).';
        if (!nextErrors.start_time && !nextErrors.end_time && startMinutes === endMinutes) {
            nextErrors.end_time = 'Start- und Endzeit sind gleich — bitte die Endzeit anpassen.';
        }
        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors);
            return;
        }

        // Stunden = (Ende - Start - Pause); Endzeit vor Startzeit zählt als Folgetag.
        // Manager speichern immer als genehmigt.
        // Name immer aus dem Mitarbeiterdatensatz — nie aus dem Formularfeld.
        const selectedEmployee = allEmployees?.find(emp => emp.id === formData.employee_id);
        const dataToSave = {
            ...formData,
            status: isManager ? 'genehmigt' : formData.status,
            employee_name: employeeNameOf(selectedEmployee) || cleanEmployeeName(formData.employee_name),
            start_time: minutesToTime(startMinutes),
            end_time: minutesToTime(endMinutes),
            break_minutes: breakMinutes,
            total_hours: workedMinutesOf(startMinutes, endMinutes, breakMinutes) / 60
        };

        setErrors({});
        const found = findSaveConflicts(
            { ...dataToSave, source_clock_entry_id: entry?.source_clock_entry_id },
            existingEntries,
            entry?.id
        );
        if (found.length > 0) {
            setConflicts(found);
            setPendingData(dataToSave);
            return;
        }

        haptics.light();
        onSave(dataToSave, entry?.id);
    };

    const closeConflict = () => {
        setConflicts(null);
        setPendingData(null);
    };

    const forceSave = () => {
        if (!pendingData) return;
        const data = pendingData;
        closeConflict();
        haptics.light();
        onSave(data, entry?.id);
    };

    const hardBlocked = isHardBlock(conflicts || []);
    const canForceSave = isManager && !hardBlocked;

    const handleEmployeeChange = (employeeId) => {
        const employee = allEmployees.find(e => e.id === employeeId);
        if (employee) {
            setErrors(prev => ({ ...prev, employee_id: undefined }));
            setFormData({
                ...formData,
                employee_id: employee.id,
                employee_name: employee.name
            });
        }
    };

    return (
        <>
        <Dialog open={open} onOpenChange={() => { closeConflict(); onClose(); }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{entry?.id ? 'Zeiteintrag bearbeiten' : 'Neuer Zeiteintrag'}</DialogTitle>
                </DialogHeader>

                {/* noValidate: die Prüfung passiert hier im Dialog, damit jede
                    Ablehnung als Meldung am Feld erscheint. */}
                <form onSubmit={handleSubmit} noValidate className="space-y-4 mt-4">

                    {/* ── Aus geplanter Schicht übernehmen ───────────────────── */}
                    <div className="rounded-xl border border-border bg-secondary/30 p-2.5">
                        <button
                            type="button"
                            onClick={applyShiftTimes}
                            disabled={!plannedShift}
                            className={cn(
                                'w-full flex items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-semibold transition-colors min-h-[38px]',
                                plannedShift
                                    ? 'bg-primary text-primary-foreground hover:opacity-90'
                                    : 'bg-secondary text-muted-foreground cursor-not-allowed'
                            )}
                        >
                            <CalendarClock className="w-4 h-4" />
                            Aus Schicht übernehmen
                        </button>
                        <p className="text-[11px] text-muted-foreground mt-1.5 text-center">
                            {plannedShift
                                ? `Geplante Schicht: ${plannedShift.start_time} – ${plannedShift.end_time}`
                                : 'Keine geplante Schicht für diesen Tag hinterlegt'}
                        </p>
                    </div>

                    {isManager && (
                        <div className="space-y-2">
                            <Label>Mitarbeiter *</Label>
                            <Select value={formData.employee_id} onValueChange={handleEmployeeChange}>
                                <SelectTrigger className={cn(errors.employee_id && 'border-destructive')}>
                                    <SelectValue placeholder="Mitarbeiter wählen..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {[...allEmployees].sort((a, b) => a.name.localeCompare(b.name, 'de')).map(emp => (
                                        <SelectItem key={emp.id} value={emp.id}>
                                            {emp.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {errors.employee_id && <p className="text-xs text-destructive">{errors.employee_id}</p>}
                        </div>
                    )}

                    {!isManager && (
                        <div className="space-y-2">
                            <Label>Mitarbeiter</Label>
                            <Input
                                value={formData.employee_name}
                                disabled
                                className="bg-card"
                            />
                        </div>
                    )}

                    <div className="space-y-2">
                        <Label>Startdatum (Schichtbeginn) *</Label>
                        <Input
                            type="date"
                            value={formData.date}
                            onChange={(e) => {
                                setFormData({ ...formData, date: e.target.value });
                                setErrors(prev => ({ ...prev, date: undefined }));
                            }}
                            className={cn(errors.date && 'border-destructive')}
                        />
                        {errors.date
                            ? <p className="text-xs text-destructive">{errors.date}</p>
                            : <p className="text-xs text-muted-foreground">Bei Nachtschichten: Datum des Schichtbeginns</p>}
                    </div>

                    {/* ── Startzeit ──────────────────────────────────────────── */}
                    <div className="space-y-2">
                        <Label>Startzeit *</Label>
                        <TimeInputWithChips
                            value={startText}
                            placeholder="2130"
                            chips={chipOptions}
                            activeMinutes={startMinutes}
                            hasError={!!errors.start_time}
                            onChange={(raw) => updateTime('start_time', raw)}
                            onBlur={() => normalizeTime('start_time')}
                            onStep={(delta) => stepTime('start_time', delta)}
                            onSelect={(minutes) => { haptics.selection?.(); setTimeField('start_time', minutes); }}
                        />
                        {errors.start_time && <p className="text-xs text-destructive">{errors.start_time}</p>}
                    </div>

                    {/* ── Endzeit ────────────────────────────────────────────── */}
                    <div className="space-y-2">
                        <Label>Endzeit *</Label>
                        <TimeInputWithChips
                            value={endText}
                            placeholder="0500"
                            chips={chipOptions}
                            activeMinutes={endMinutes}
                            hasError={!!errors.end_time}
                            onChange={(raw) => updateTime('end_time', raw)}
                            onBlur={() => normalizeTime('end_time')}
                            onStep={(delta) => stepTime('end_time', delta)}
                            onSelect={(minutes) => { haptics.selection?.(); setTimeField('end_time', minutes); }}
                        />
                        {errors.end_time && <p className="text-xs text-destructive">{errors.end_time}</p>}
                    </div>

                    {/* ── Live-Anzeige ───────────────────────────────────────── */}
                    <div className="rounded-xl bg-status-warn/15 border border-status-warn/25 p-3">
                        <div className="flex items-baseline justify-between gap-2">
                            <p className="text-sm font-semibold text-status-warn tabular-nums">
                                {timeLabel(startMinutes)} – {timeLabel(endMinutes)}
                                {isOvernight && <span className="ml-1 text-[11px] font-bold">(+1)</span>}
                            </p>
                            <p className="text-sm font-bold text-status-warn tabular-nums">
                                {totalHours.toFixed(2).replace('.', ',')} h
                            </p>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1">
                            {isOvernight && '🌙 Nachtschicht — endet am Folgetag · '}
                            {breakMinutes > 0 ? `inkl. ${breakMinutes} Min Pause` : 'ohne Pause'}
                        </p>
                    </div>

                    {/* ── Pause ──────────────────────────────────────────────── */}
                    <div className="space-y-2">
                        <Label>Pausenzeit (Minuten)</Label>
                        <div className="flex gap-1.5">
                            {BREAK_CHIPS.map(value => {
                                const isActive = breakMinutes === value;
                                return (
                                    <button
                                        key={value}
                                        type="button"
                                        onClick={() => { haptics.selection?.(); setBreak(value); }}
                                        aria-pressed={isActive}
                                        className={cn(
                                            'flex-1 rounded-full border text-[11.5px] font-medium tabular-nums transition-colors min-h-[34px]',
                                            isActive
                                                ? 'border-primary bg-primary/15 text-primary'
                                                : 'border-border text-muted-foreground hover:text-foreground hover:bg-secondary/60'
                                        )}
                                    >
                                        {value}
                                    </button>
                                );
                            })}
                        </div>
                        <Input
                            type="number"
                            value={formData.break_minutes}
                            onChange={(e) => setBreak(e.target.value)}
                            placeholder="z.B. 30"
                            className="tabular-nums"
                        />
                        {!breakTouched && autoBreak > 0 && (
                            <p className="text-xs text-status-warn">
                                ⚖️ Gesetzliche Pause automatisch eingetragen ({autoBreak} Min.) – vollständig bezahlt. Manuell anpassbar.
                            </p>
                        )}
                    </div>

                    {isManager ? (
                        <div className="space-y-1.5">
                            <Label>Status</Label>
                            <div className="flex items-center gap-2 rounded-xl border border-status-ok/30 bg-status-ok/10 px-3 py-2 min-h-[38px]">
                                <CheckCircle2 className="w-4 h-4 text-status-ok shrink-0" />
                                <span className="text-[13px] font-semibold text-status-ok">Genehmigt</span>
                                <span className="text-[11px] text-muted-foreground">wird beim Speichern gesetzt</span>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            <Label>Status</Label>
                            <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}>
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="entwurf">Entwurf</SelectItem>
                                    <SelectItem value="eingereicht">Eingereicht</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    )}

                    <div className="space-y-2">
                        <Label>Notizen</Label>
                        <Textarea
                            value={formData.notes}
                            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                            placeholder="Optional: Zusätzliche Informationen..."
                            rows={2}
                        />
                    </div>

                    <div className="flex gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={onClose} className="flex-1">
                            Abbrechen
                        </Button>
                        <Button type="submit" className="flex-1 bg-status-warn/70 hover:bg-status-warn/70">
                            Speichern
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>

        {/* ── Dubletten-Warnung ─────────────────────────────────────────── */}
        <Dialog open={!!conflicts} onOpenChange={(o) => { if (!o) closeConflict(); }}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                    <DialogTitle className="flex items-start gap-2 text-[15px] leading-snug">
                        <AlertTriangle className="w-4 h-4 text-status-warn shrink-0 mt-0.5" />
                        {conflicts?.[0] ? conflictTitle(conflicts[0]) : 'Dublette'}
                    </DialogTitle>
                </DialogHeader>

                <div className="space-y-2 text-[13.5px]">
                    {conflicts?.slice(1).map((c, i) => (
                        <p key={i} className="rounded-xl bg-status-warn/10 px-3 py-2 text-status-warn">
                            {describeDuplicate(c.reason, c.other)}
                        </p>
                    ))}
                    {!canForceSave && (
                        <p className="text-[12px] text-muted-foreground">
                            {hardBlocked
                                ? 'Dieser Eintrag ist eine Dublette und kann nicht gespeichert werden.'
                                : 'Nur Manager können den Eintrag trotzdem speichern.'}
                        </p>
                    )}
                </div>

                <DialogFooter className="gap-2">
                    <Button variant="outline" onClick={closeConflict} className="flex-1">
                        Abbrechen
                    </Button>
                    {canForceSave && (
                        <Button onClick={forceSave} className="flex-1">
                            Trotzdem speichern
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
        </>
    );
}