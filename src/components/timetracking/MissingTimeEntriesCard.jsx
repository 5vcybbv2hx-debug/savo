import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { fetchUntilDateCovered } from '@/lib/adaptiveFetch';
import { cleanEmployeeName, employeeNameOf } from '@/lib/employeeName';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Trash2 } from 'lucide-react';
import { format, parseISO, endOfMonth } from 'date-fns';
import { de } from 'date-fns/locale';
import { toast } from 'sonner';

const minutesOf = (start, end) => {
    const [sh, sm] = String(start || '').split(':').map(Number);
    const [eh, em] = String(end || '').split(':').map(Number);
    if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
    let minutes = eh * 60 + em - (sh * 60 + sm);
    if (minutes < 0) minutes += 24 * 60;
    return minutes;
};

const defaultBreak = (plannedMinutes) => {
    if (plannedMinutes >= 9 * 60) return 45;
    if (plannedMinutes >= 6 * 60) return 30;
    return 0;
};

const hoursOf = (start, end, breakMinutes) => {
    const net = minutesOf(start, end) - (Number(breakMinutes) || 0);
    return Math.max(0, Math.round((net / 60) * 100) / 100);
};

const clock = (value) => (value ? String(value).slice(0, 5) : '');

export default function MissingTimeEntriesCard({ month }) {
    const queryClient = useQueryClient();
    const today = format(new Date(), 'yyyy-MM-dd');
    const from = `${month}-01`;
    const to = format(endOfMonth(parseISO(`${month}-01`)), 'yyyy-MM-dd');

    const { data: shifts = [] } = useQuery({
        queryKey: ['missing-shifts', month],
        queryFn: () => base44.entities.Shift.list('-date', 500),
        staleTime: 60 * 1000,
    });

    const { data: entries = [] } = useQuery({
        queryKey: ['missing-time-entries', month],
        queryFn: () => fetchUntilDateCovered((limit) => base44.entities.TimeEntry.list('-date', limit), from, to),
        staleTime: 60 * 1000,
    });

    const { data: employees = [] } = useQuery({
        queryKey: ['missing-time-employees'],
        queryFn: () => base44.entities.Employee.filter({ is_active: true }, 'name', 200),
        staleTime: 60 * 1000,
    });

    const [selectedShift, setSelectedShift] = useState(null);
    const [cancelTarget, setCancelTarget] = useState(null);
    const [form, setForm] = useState({
        start_time: '', end_time: '', break_minutes: 0, total_hours: 0, notes: '', status: 'genehmigt',
    });

    const employeeById = useMemo(() => {
        const map = {};
        employees.forEach((employee) => { map[employee.id] = employee; });
        return map;
    }, [employees]);

    const missing = useMemo(() => {
        const booked = new Set((entries || []).map((entry) => `${entry.employee_id}|${entry.date}`));
        return (shifts || [])
            .filter((shift) => shift?.date && shift.date.startsWith(month) && shift.date < today)
            .filter((shift) => !booked.has(`${shift.employee_id}|${shift.date}`))
            .filter((shift) => shift.status !== 'storniert')
            .sort((a, b) => (a.date < b.date ? 1 : -1));
    }, [shifts, entries, month, today]);

    // total_hours folgt immer aus Zeiten minus Pause
    useEffect(() => {
        setForm((prev) => ({ ...prev, total_hours: hoursOf(prev.start_time, prev.end_time, prev.break_minutes) }));
    }, [form.start_time, form.end_time, form.break_minutes]);

    const openDialog = (shift) => {
        const planned = minutesOf(shift.start_time, shift.end_time);
        setSelectedShift(shift);
        setForm({
            start_time: clock(shift.start_time),
            end_time: clock(shift.end_time),
            break_minutes: defaultBreak(planned),
            total_hours: hoursOf(shift.start_time, shift.end_time, defaultBreak(planned)),
            notes: 'Nachgetragen aus Schichtplan',
            status: 'genehmigt',
        });
    };

    const createMutation = useMutation({
        mutationFn: (payload) => base44.entities.TimeEntry.create(payload),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['time-entries'] });
            queryClient.invalidateQueries({ queryKey: ['missing-time-entries', month] });
            queryClient.invalidateQueries({ queryKey: ['minijob-team', month] });
            toast.success('Zeit aus Schichtplan nachgetragen');
            setSelectedShift(null);
        },
    });

    // Spontan frei: Schicht stornieren, keine Stunden buchen
    const cancelMutation = useMutation({
        mutationFn: (shift) => {
            const note = `spontan frei, von Pierre freigegeben am ${format(new Date(), 'dd.MM.yyyy')}`;
            return base44.entities.Shift.update(shift.id, {
                status: 'storniert',
                notes: [shift.notes, note].filter(Boolean).join(' · '),
            });
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['missing-shifts', month] });
            queryClient.invalidateQueries({ queryKey: ['shifts'] });
            toast.success('Schicht storniert');
        },
        onError: () => toast.error('Schicht konnte nicht storniert werden'),
    });

    const handleSave = () => {
        if (!selectedShift) return;
        const employee = employeeById[selectedShift.employee_id];
        createMutation.mutate({
            employee_id: selectedShift.employee_id,
            employee_name: employeeNameOf(employee) || cleanEmployeeName(selectedShift.employee_name) || 'Unbekannt',
            date: selectedShift.date,
            start_time: form.start_time,
            end_time: form.end_time,
            break_minutes: Number(form.break_minutes) || 0,
            total_hours: Number(form.total_hours) || 0,
            notes: form.notes,
            status: form.status,
            employee_confirmed: false,
        });
    };

    const shown = missing.slice(0, 5);
    const rest = missing.length - shown.length;

    return (
        <Card className="p-4 bg-card border-border/50">
            <div className="flex items-center justify-between gap-3 mb-2">
                <p className="card-head-title">Fehlende Stempel</p>
                {missing.length > 0 && (
                    <span className="chip bg-secondary text-secondary-foreground tabular-nums">{missing.length}</span>
                )}
            </div>

            {missing.length === 0 ? (
                <p className="text-[12px] text-muted-foreground">Alle geplanten Schichten haben Zeiten</p>
            ) : (
                <div className="divide-y divide-border/50">
                    {shown.map((shift) => {
                        const employee = employeeById[shift.employee_id];
                        return (
                            <div key={shift.id} className="flex items-center justify-between gap-3 py-2">
                                <div className="min-w-0">
                                    <p className="text-[13px] font-medium text-foreground truncate">
                                        {employee?.short_name || employee?.name || shift.employee_name || 'Unbekannt'}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground tabular-nums">
                                        {format(parseISO(shift.date), 'dd.MM.', { locale: de })} · {clock(shift.start_time)}–{clock(shift.end_time)}
                                    </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-8 text-xs"
                                        onClick={() => openDialog(shift)}
                                    >
                                        Übernehmen
                                    </Button>
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                        title="Frei gegeben"
                                        aria-label="Frei gegeben"
                                        onClick={() => setCancelTarget(shift)}
                                    >
                                        <Trash2 className="w-4 h-4" />
                                    </Button>
                                </div>
                            </div>
                        );
                    })}
                    {rest > 0 && (
                        <p className="text-[11px] text-muted-foreground pt-2">{rest} weitere</p>
                    )}
                </div>
            )}

            <Dialog open={!!selectedShift} onOpenChange={(open) => { if (!open) setSelectedShift(null); }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Zeit nachtragen</DialogTitle>
                    </DialogHeader>
                    {selectedShift && (
                        <div className="space-y-3">
                            <p className="text-[12px] text-muted-foreground">
                                {employeeById[selectedShift.employee_id]?.name || selectedShift.employee_name} ·{' '}
                                {format(parseISO(selectedShift.date), 'dd.MM.yyyy', { locale: de })}
                            </p>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <Label htmlFor="mt-start">Beginn</Label>
                                    <Input
                                        id="mt-start"
                                        type="time"
                                        value={form.start_time}
                                        onChange={(e) => setForm((p) => ({ ...p, start_time: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="mt-end">Ende</Label>
                                    <Input
                                        id="mt-end"
                                        type="time"
                                        value={form.end_time}
                                        onChange={(e) => setForm((p) => ({ ...p, end_time: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="mt-break">Pause (Min)</Label>
                                    <Input
                                        id="mt-break"
                                        type="number"
                                        inputMode="numeric"
                                        value={form.break_minutes}
                                        onChange={(e) => setForm((p) => ({ ...p, break_minutes: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="mt-hours">Stunden</Label>
                                    <Input
                                        id="mt-hours"
                                        type="number"
                                        step="0.01"
                                        inputMode="decimal"
                                        value={form.total_hours}
                                        onChange={(e) => setForm((p) => ({ ...p, total_hours: e.target.value }))}
                                    />
                                </div>
                            </div>
                            <div>
                                <Label htmlFor="mt-status">Status</Label>
                                <Select
                                    value={form.status}
                                    onValueChange={(value) => setForm((p) => ({ ...p, status: value }))}
                                >
                                    <SelectTrigger id="mt-status"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="genehmigt">genehmigt</SelectItem>
                                        <SelectItem value="eingereicht">eingereicht</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div>
                                <Label htmlFor="mt-notes">Notiz</Label>
                                <Input
                                    id="mt-notes"
                                    value={form.notes}
                                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                                />
                            </div>
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setSelectedShift(null)}>Abbrechen</Button>
                        <Button onClick={handleSave} disabled={createMutation.isPending}>
                            {createMutation.isPending ? 'Speichert…' : 'Nach tragen'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!cancelTarget} onOpenChange={(open) => { if (!open) setCancelTarget(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Schicht stornieren?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Person hat spontan frei bekommen. Die Schicht bleibt im Schichtplan als storniert sichtbar, es werden keine Stunden gebucht.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Abbrechen</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => { cancelMutation.mutate(cancelTarget); setCancelTarget(null); }}
                        >
                            Stornieren
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Card>
    );
}