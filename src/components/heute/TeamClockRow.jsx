import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { getBusinessDay } from '@/lib/businessDay';
import { STALE } from '@/lib/queryUtils';
import { clockOutAll } from '@/lib/clockOutAll';
import { usePermissions } from '@/components/auth/usePermissions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

const MAX_NAMES = 2;   // ab 5 Namen: 2 Namen + "und N weitere"

/** Vorname: short_name aus Employee, sonst erster Namensteil des Eintrags. */
function displayName(entry, employeesById) {
    const employee = employeesById[entry.employee_id];
    if (employee?.short_name?.trim()) return employee.short_name.trim();
    const full = employee?.name || entry.employee_name || '';
    return full.trim().split(/\s+/)[0] || '—';
}

function nameList(names) {
    if (names.length <= MAX_NAMES) return names.join(', ');
    return `${names.slice(0, MAX_NAMES).join(', ')} und ${names.length - MAX_NAMES} weitere`;
}

/**
 * Kompakte Zeile auf der Heute-Seite: wer ist JETZT eingestempelt
 * (Geschäftstag 05:00–05:00). Antippen öffnet die Zeiterfassung.
 * Manager/Admin können alle laufenden Stempelungen auf einmal beenden.
 */
export default function TeamClockRow() {
    const permissions = usePermissions();
    const queryClient = useQueryClient();
    const [confirmOpen, setConfirmOpen] = useState(false);

    // Zeiterfassung = canViewOwnTimeEntries (Schlüssel time_own, Stufe view)
    const canSee = permissions.canViewShifts || permissions.canViewOwnTimeEntries;
    const canBulkClockOut = permissions.isManager || permissions.isAdmin;

    // Geschäftstag der Bar: 05:00 bis 05:00
    const today = getBusinessDay();
    const dayStart = new Date(`${today}T05:00:00`);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);

    const { data: entries = [] } = useQuery({
        queryKey: ['team-clock-row', today],
        queryFn: () => base44.entities.ClockEntry.filter(
            { clock_in: { $gte: dayStart.toISOString() } },
            '-clock_in',
            200
        ),
        staleTime: STALE.FAST,
        refetchInterval: 60_000,
        enabled: canSee,
    });

    const { data: employees = [] } = useQuery({
        queryKey: ['employees'],
        queryFn: () => base44.entities.Employee.filter({ is_active: true }),
        staleTime: STALE.SLOW,
        enabled: canSee,
    });

    const onDuty = useMemo(() => {
        const employeesById = Object.fromEntries(employees.map(e => [e.id, e]));

        // Nur Einträge des heutigen Geschäftstags, neueste zuerst
        const todays = entries
            .filter(e => {
                if (!e.clock_in) return false;
                const t = new Date(e.clock_in);
                return t >= dayStart && t < dayEnd;
            })
            .sort((a, b) => new Date(b.clock_in) - new Date(a.clock_in));

        // Pro Person zählt der letzte Eintrag: noch offen = gerade im Dienst
        const latestByEmployee = new Map();
        todays.forEach(entry => {
            const key = entry.employee_id || entry.employee_name;
            if (!latestByEmployee.has(key)) latestByEmployee.set(key, entry);
        });

        const people = [];
        latestByEmployee.forEach(entry => {
            if (!entry.clock_out) people.push({ entry, name: displayName(entry, employeesById) });
        });

        return people.sort((a, b) => a.name.localeCompare(b.name, 'de'));
    }, [entries, employees, today]);

    // Nur laufende Einträge (nicht in Pause) werden ausgestempelt
    const clockedIn = onDuty.filter(p => p.entry.status === 'clocked_in');

    const clockOutAllMutation = useMutation({
        mutationFn: () => clockOutAll({ entries: clockedIn.map(p => p.entry), employees }),
        onSuccess: ({ errors, successCount }) => {
            queryClient.invalidateQueries({ queryKey: ['team-clock-row'] });
            queryClient.invalidateQueries({ queryKey: ['clockEntries'] });
            queryClient.invalidateQueries({ queryKey: ['time-entries'] });
            setConfirmOpen(false);
            errors.forEach(e => toast.error(`${e.name}: ${e.message}`));
            if (successCount > 0) {
                toast.success(successCount === 1 ? '1 Person ausgestempelt' : `${successCount} Personen ausgestempelt`);
            }
        },
    });

    if (!canSee) return null;
    if (onDuty.length === 0) return null;

    return (
        <>
            <div className="flex items-center gap-2 rounded-2xl border border-border/50 bg-card pl-3 pr-2 py-2">
                <Link to="/TimeTracking" className="flex items-start gap-2 min-w-0 flex-1 py-1">
                    <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
                    <span className="w-2 h-2 rounded-full bg-status-ok shrink-0 mt-[5px]" />
                    <p className="text-[13.5px] leading-snug text-foreground min-w-0">
                        <span className="text-muted-foreground">Im Dienst: </span>
                        {nameList(onDuty.map(p => p.name))}
                    </p>
                </Link>
                {canBulkClockOut && clockedIn.length > 0 && (
                    <button
                        type="button"
                        onClick={() => setConfirmOpen(true)}
                        className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-2.5 text-[11.5px] font-medium text-primary"
                    >
                        Alle abstempeln
                    </button>
                )}
            </div>

            <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle className="text-[15px]">
                            {clockedIn.length === 1 ? '1 Person ausstempeln?' : `${clockedIn.length} Personen ausstempeln?`}
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-2 text-[13.5px]">
                        <p className="text-foreground">{clockedIn.map(p => p.name).join(', ')}</p>
                        <p className="text-muted-foreground">Die Zeit wird gebucht und der Verdienst angezeigt.</p>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => setConfirmOpen(false)}>Abbrechen</Button>
                        <Button
                            variant="destructive"
                            onClick={() => clockOutAllMutation.mutate()}
                            disabled={clockOutAllMutation.isPending}
                        >
                            {clockOutAllMutation.isPending ? 'Wird ausgeführt...' : 'Alle ausstempeln'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}