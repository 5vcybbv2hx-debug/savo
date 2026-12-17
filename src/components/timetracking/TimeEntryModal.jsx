import React, { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertTriangle } from 'lucide-react';
import { conflictTitle, describeDuplicate, findSaveConflicts, isHardBlock } from '@/lib/timeEntryDuplicates';
import { cleanEmployeeName, employeeNameOf } from '@/lib/employeeName';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { haptics } from "@/components/utils/haptics";

export default function TimeEntryModal({ open, onClose, entry, currentEmployee, allEmployees, isManager, onSave, existingEntries = [] }) {
    // Dubletten-Warnung vor dem Speichern
    const [conflicts, setConflicts] = useState(null);
    const [pendingData, setPendingData] = useState(null);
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
        }
    }, [entry, currentEmployee, open]);

    const calculateLegalBreak = (startTime, endTime) => {
        if (!startTime || !endTime) return 0;
        const [startH, startM] = String(startTime || '').split(':').map(Number);
        const [endH, endM] = String(endTime || '').split(':').map(Number);
        if ([startH, startM, endH, endM].some(Number.isNaN)) return 0;
        let totalMinutes = (endH * 60 + endM) - (startH * 60 + startM);
        if (totalMinutes < 0) totalMinutes += 24 * 60;
        const workHours = totalMinutes / 60;
        if (workHours > 9) return 45;
        if (workHours > 6) return 30;
        return 0;
    };

    const calculateHours = () => {
        if (!formData.start_time || !formData.end_time) return 0;
        
        const [startH, startM] = String(formData.start_time || '').split(':').map(Number);
        const [endH, endM] = String(formData.end_time || '').split(':').map(Number);
        if ([startH, startM, endH, endM].some(Number.isNaN)) return 0;

        let totalMinutes = (endH * 60 + endM) - (startH * 60 + startM);
        if (totalMinutes < 0) totalMinutes += 24 * 60; // Overnight shift
        
        totalMinutes -= formData.break_minutes || 0;
        
        return Math.max(0, totalMinutes / 60);
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        
        const totalHours = calculateHours();
        // Name immer aus dem Mitarbeiterdatensatz — nie aus dem Formularfeld.
        const selectedEmployee = allEmployees?.find(emp => emp.id === formData.employee_id);
        const dataToSave = {
            ...formData,
            employee_name: employeeNameOf(selectedEmployee) || cleanEmployeeName(formData.employee_name),
            break_minutes: Number(formData.break_minutes) || 0,
            total_hours: totalHours
        };
        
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
            setFormData({
                ...formData,
                employee_id: employee.id,
                employee_name: employee.name
            });
        }
    };

    const totalHours = calculateHours();

    return (
        <>
        <Dialog open={open} onOpenChange={() => { closeConflict(); onClose(); }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{entry?.id ? 'Zeiteintrag bearbeiten' : 'Neuer Zeiteintrag'}</DialogTitle>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4 mt-4">
                    {isManager && (
                        <div className="space-y-2">
                            <Label>Mitarbeiter *</Label>
                            <Select value={formData.employee_id} onValueChange={handleEmployeeChange}>
                                <SelectTrigger>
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
                            onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                            required
                        />
                        <p className="text-xs text-muted-foreground">Bei Nachtschichten: Datum des Schichtbeginns</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                            <Label>Startzeit *</Label>
                            <Input
                                type="time"
                                value={formData.start_time}
                                onChange={(e) => {
                                    const newStart = e.target.value;
                                    const autoBreak = calculateLegalBreak(newStart, formData.end_time);
                                    setFormData({ ...formData, start_time: newStart, break_minutes: autoBreak });
                                }}
                                required
                            />
                        </div>

                        <div className="space-y-2">
                            <Label>Endzeit *</Label>
                            <Input
                                type="time"
                                value={formData.end_time}
                                onChange={(e) => {
                                    const newEnd = e.target.value;
                                    const autoBreak = calculateLegalBreak(formData.start_time, newEnd);
                                    setFormData({ ...formData, end_time: newEnd, break_minutes: autoBreak });
                                }}
                                required
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label>Pausenzeit (Minuten)</Label>
                        <Input
                            type="number"
                            value={formData.break_minutes}
                            onChange={(e) => setFormData({ ...formData, break_minutes: e.target.value })}
                            placeholder="z.B. 30"
                            min="0"
                        />
                        {formData.break_minutes > 0 && (
                            <p className="text-xs text-status-warn">
                                ⚖️ Gesetzliche Pause automatisch eingetragen ({formData.break_minutes} Min.) – vollständig bezahlt. Manuell anpassbar.
                            </p>
                        )}
                    </div>

                    {totalHours > 0 && (
                        <div className="p-3 bg-status-warn/15 border border-status-warn/25 rounded-lg">
                            <p className="text-sm font-semibold text-status-warn">
                                Gesamtzeit: {(totalHours + Math.min(Number(formData.break_minutes) || 0, 45) / 60).toFixed(2)}h bezahlt ({totalHours.toFixed(2)}h Netto)
                                {formData.start_time && formData.end_time && formData.end_time < formData.start_time && (
                                    <span className="ml-2 text-xs text-status-warn">🌙 Nachtschicht (endet am Folgetag)</span>
                                )}
                            </p>
                        </div>
                    )}

                    <div className="space-y-2">
                        <Label>Status</Label>
                        <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}>
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="entwurf">Entwurf</SelectItem>
                                <SelectItem value="eingereicht">Eingereicht</SelectItem>
                                {isManager && <SelectItem value="genehmigt">Genehmigt</SelectItem>}
                            </SelectContent>
                        </Select>
                    </div>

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