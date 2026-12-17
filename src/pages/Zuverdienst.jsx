import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { differenceInMinutes, format, parseISO } from 'date-fns';
import { Coins, Clock, Lock, Plus } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useCurrentEmployee } from '@/hooks/useCurrentEmployee';
import { useZuverdienstAccess } from '@/hooks/useZuverdienstAccess';
import { STALE } from '@/lib/queryUtils';
import { cleanEmployeeName, employeeNameOf } from '@/lib/employeeName';
import { hourlyRateOf, computeNextDue, isRecurring } from '@/lib/todoRecurrence';
import ZuverdienstCard from '@/components/zuverdienst/ZuverdienstCard';
import ZuverdienstPersonPicker from '@/components/zuverdienst/ZuverdienstPersonPicker';
import ZuverdienstVorschlaege from '@/components/zuverdienst/ZuverdienstVorschlaege';
import AufgabeVorschlagenDialog from '@/components/zuverdienst/AufgabeVorschlagenDialog';
import { haptics } from '@/components/utils/haptics';
import { toast } from 'sonner';

function Section({ label, hint, children }) {
    return (
        <section className="space-y-2">
            <div className="px-1">
                <p className="text-[13.5px] font-medium text-foreground tracking-tight">{label}</p>
                {hint && <p className="text-[11.5px] text-muted-foreground">{hint}</p>}
            </div>
            {children}
        </section>
    );
}

export default function Zuverdienst() {
    const queryClient = useQueryClient();
    const { companyInfo, assignedEmployeeId, isManager, hasAccess, isLoading: accessLoading } = useZuverdienstAccess();
    const { data: currentEmployee } = useCurrentEmployee();
    const [proposalOpen, setProposalOpen] = useState(false);

    const { data: todos = [] } = useQuery({
        queryKey: ['zuverdienst-todos'],
        queryFn: () => base44.entities.TodoItem.filter({ zuverdienst: true, is_archived: false }, '-created_date', 200),
        staleTime: STALE.MEDIUM,
        enabled: hasAccess,
    });

    const { data: proposals = [] } = useQuery({
        queryKey: ['zuverdienst-vorschlaege'],
        queryFn: () => base44.entities.TodoItem.filter({ zuverdienst: true, requires_approval: true, is_archived: false }, '-created_date', 100),
        staleTime: STALE.FAST,
        enabled: hasAccess,
    });

    const { data: employees = [] } = useQuery({
        queryKey: ['employees'],
        queryFn: () => base44.entities.Employee.filter({ is_active: true }, 'name', 200),
        staleTime: STALE.SLOW,
        enabled: hasAccess,
    });

    const { data: clockEntries = [] } = useQuery({
        queryKey: ['zuverdienst-clock-entries'],
        queryFn: async () => {
            const recent = await base44.entities.ClockEntry.list('-clock_in', 200);
            return recent.filter(e => !!e.task_id);
        },
        staleTime: STALE.FAST,
        refetchInterval: 60000,
        enabled: hasAccess,
    });

    const invalidateTodos = () => {
        queryClient.invalidateQueries({ queryKey: ['zuverdienst-todos'] });
        queryClient.invalidateQueries({ queryKey: ['zuverdienst-vorschlaege'] });
    };

    const updateTodo = useMutation({
        mutationFn: ({ id, data }) => base44.entities.TodoItem.update(id, data),
        onSuccess: invalidateTodos,
    });

    const createTodo = useMutation({
        mutationFn: (data) => base44.entities.TodoItem.create(data),
        onSuccess: invalidateTodos,
    });

    const createClockEntry = useMutation({
        mutationFn: (data) => base44.entities.ClockEntry.create(data),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['zuverdienst-clock-entries'] }),
    });

    const updateClockEntry = useMutation({
        mutationFn: ({ id, data }) => base44.entities.ClockEntry.update(id, data),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['zuverdienst-clock-entries'] }),
    });

    const me = currentEmployee?.name;

    const entriesByTask = useMemo(() => {
        const map = {};
        clockEntries.forEach(entry => {
            if (!entry.task_id) return;
            if (!map[entry.task_id]) map[entry.task_id] = [];
            map[entry.task_id].push(entry);
        });
        return map;
    }, [clockEntries]);

    const isMine = (todo) => !!me && (todo.assigned_to === me || todo.assigned_to_names?.includes(me));

    const runningEntryOf = (todo) =>
        (entriesByTask[todo.id] || []).find(e => !e.clock_out && e.employee_id === currentEmployee?.id) || null;

    const lastEntryOf = (todo) =>
        (entriesByTask[todo.id] || [])
            .filter(e => e.clock_out)
            .sort((a, b) => new Date(b.clock_out) - new Date(a.clock_out))[0] || null;

    const rateOf = (todo) => hourlyRateOf(todo, employees.find(e => e.name === todo.assigned_to) || currentEmployee);

    const handleTake = (todo) => {
        if (!currentEmployee) return;
        haptics.selection();
        updateTodo.mutate({
            id: todo.id,
            data: { assigned_to: currentEmployee.name, assigned_to_names: [currentEmployee.name] },
        });
    };

    const handleAssign = (todo, name) => {
        updateTodo.mutate({
            id: todo.id,
            data: { assigned_to: name || '', assigned_to_names: name ? [name] : [] },
        });
    };

    // Abhaken ohne Übernahme: assigned_to bleibt unberührt.
    const handleComplete = (todo) => {
        haptics.light();
        const data = {
            status: 'erledigt',
            completed_at: new Date().toISOString(),
            completed_by: currentEmployee?.name || '',
        };
        if (isRecurring(todo)) {
            data.next_due = computeNextDue(todo);
            data.due_date = data.next_due;
            data.status = 'offen';
            toast.success(`Erledigt · nächster Termin ${format(parseISO(data.next_due), 'dd.MM.yyyy')}`);
        } else {
            toast.success('Erledigt');
        }
        updateTodo.mutate({ id: todo.id, data });
    };

    const handleClockIn = (todo) => {
        if (!currentEmployee) return;
        haptics.light();
        createClockEntry.mutate({
            employee_id: currentEmployee.id,
            employee_name: employeeNameOf(currentEmployee),
            task_id: todo.id,
            clock_in: new Date().toISOString(),
            status: 'clocked_in',
            notes: `Zuverdienst: ${todo.title}`,
        });
    };

    const handleClockOut = async (todo, entry) => {
        const now = new Date();
        const minutes = differenceInMinutes(now, new Date(entry.clock_in));
        const hours = Math.round((minutes / 60) * 100) / 100;
        haptics.medium();
        await updateClockEntry.mutateAsync({
            id: entry.id,
            data: {
                clock_out: now.toISOString(),
                status: 'clocked_out',
                total_hours: hours,
            },
        });
        // Wie jeder andere Stempel: normaler TimeEntry — voll bezahlt, zählt zur Minijob-Grenze.
        await base44.entities.TimeEntry.create({
            employee_id: entry.employee_id,
            employee_name: employeeNameOf(entry.employee_id === currentEmployee?.id ? currentEmployee : null)
                || cleanEmployeeName(entry.employee_name),
            date: format(new Date(entry.clock_in), 'yyyy-MM-dd'),
            start_time: format(new Date(entry.clock_in), 'HH:mm'),
            end_time: format(now, 'HH:mm'),
            break_minutes: 0,
            total_hours: hours,
            status: 'eingereicht',
            task_id: todo.id,
            source_clock_entry_id: entry.id,
        });
        queryClient.invalidateQueries({ queryKey: ['time-entries'], exact: false });
        toast.success(`Gestempelt: ${minutes} Min · ${((minutes / 60) * rateOf(todo)).toFixed(2)} €`);
    };

    const handlePropose = ({ title, description, recurrence }) => {
        if (!currentEmployee) {
            toast.error('Kein Mitarbeiterprofil gefunden.');
            return;
        }
        createTodo.mutate({
            title,
            description,
            recurrence,
            zuverdienst: true,
            requires_approval: true,
            status: 'offen',
            category: 'Sonstiges',
            created_by_name: currentEmployee.name,
        });
        toast.success('Vorschlag gesendet — ein Manager prüft ihn.');
    };

    const handleApprove = (todo) => {
        const data = { requires_approval: false, approved_by: currentEmployee?.name || '', status: 'offen' };
        if (isRecurring(todo) && !todo.next_due) {
            data.next_due = computeNextDue(todo);
            data.due_date = data.next_due;
        }
        updateTodo.mutate({ id: todo.id, data });
        toast.success('Vorschlag angenommen');
    };

    const handleReject = (todo) => {
        updateTodo.mutate({ id: todo.id, data: { status: 'abgelehnt', is_archived: true } });
        toast.success('Vorschlag abgelehnt');
    };

    // Alle Zuverdienst-Aufgaben sind immer sichtbar — sortiert nach nächstem Termin.
    const tasks = useMemo(() => todos
        .filter(t => t.requires_approval !== true)
        .filter(t => t.sichtbar_fuer !== 'manager' || isManager)
        .sort((a, b) => {
            const da = a.next_due || '9999-12-31';
            const db = b.next_due || '9999-12-31';
            if (da !== db) return da.localeCompare(db);
            return (a.title || '').localeCompare(b.title || '');
        }), [todos, isManager]);

    if (accessLoading) {
        return (
            <div className="max-w-2xl mx-auto px-5 py-4 pb-28 md:pb-8">
                <div className="h-24 rounded-2xl bg-card animate-pulse" />
            </div>
        );
    }

    if (!hasAccess) {
        return (
            <div className="max-w-2xl mx-auto px-5 py-10">
                <Card className="p-6 text-center space-y-2">
                    <Lock className="w-6 h-6 text-muted-foreground mx-auto" />
                    <p className="text-sm font-semibold text-foreground">Kein Zugang</p>
                    <p className="text-[12px] text-muted-foreground">Zuverdienst ist derzeit für eine andere Person freigegeben.</p>
                </Card>
            </div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto px-5 py-4 pb-28 md:pb-8 space-y-5">
            <div className="page-header">
                <div>
                    <h1 className="page-title flex items-center gap-2">
                        <Coins className="w-5 h-5 text-primary" />
                        Zuverdienst
                    </h1>
                    <p className="page-subtitle">Bezahlte Aufgaben abhaken, übernehmen und über die Stempeluhr erfassen</p>
                </div>
                {!isManager && (
                    <Button onClick={() => setProposalOpen(true)} variant="outline" className="h-9 shrink-0">
                        <Plus className="w-4 h-4 mr-1.5" />
                        Aufgabe vorschlagen
                    </Button>
                )}
            </div>

            {isManager && (
                <ZuverdienstPersonPicker
                    companyInfo={companyInfo}
                    employees={employees}
                    assignedEmployeeId={assignedEmployeeId}
                />
            )}

            {isManager && proposals.length > 0 && (
                <ZuverdienstVorschlaege proposals={proposals} onApprove={handleApprove} onReject={handleReject} />
            )}

            <Section label="Aufgaben" hint="Sortiert nach nächstem Termin — abhaken oder übernehmen">
                {tasks.length === 0 ? (
                    <p className="text-sm text-muted-foreground px-1">Gerade nichts offen.</p>
                ) : tasks.map(todo => (
                    <ZuverdienstCard
                        key={todo.id}
                        todo={todo}
                        rate={rateOf(todo)}
                        isMine={isMine(todo)}
                        runningEntry={runningEntryOf(todo)}
                        lastEntry={lastEntryOf(todo)}
                        isManager={isManager}
                        employees={employees}
                        onTake={() => handleTake(todo)}
                        onAssign={(name) => handleAssign(todo, name)}
                        onComplete={() => handleComplete(todo)}
                        onClockIn={() => handleClockIn(todo)}
                        onClockOut={() => handleClockOut(todo, runningEntryOf(todo))}
                    />
                ))}
            </Section>

            {tasks.some(t => runningEntryOf(t)) && (
                <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 px-1">
                    <Clock className="w-3.5 h-3.5" />
                    Laufende Stempelungen erscheinen auch in der Zeiterfassung.
                </p>
            )}

            <AufgabeVorschlagenDialog
                open={proposalOpen}
                onOpenChange={setProposalOpen}
                onSubmit={handlePropose}
                isSaving={createTodo.isPending}
            />
        </div>
    );
}