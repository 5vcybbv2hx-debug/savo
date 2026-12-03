import React, { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { differenceInMinutes, format } from 'date-fns';
import { Coins, Clock } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { usePermissions } from '@/components/auth/usePermissions';
import { useCurrentEmployee } from '@/hooks/useCurrentEmployee';
import { STALE } from '@/lib/queryUtils';
import { hourlyRateOf } from '@/lib/todoRecurrence';
import ZuverdienstCard from '@/components/zuverdienst/ZuverdienstCard';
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
    const permissions = usePermissions();
    const queryClient = useQueryClient();
    const { data: currentEmployee } = useCurrentEmployee();

    const { data: todos = [] } = useQuery({
        queryKey: ['zuverdienst-todos'],
        queryFn: () => base44.entities.TodoItem.filter({ zuverdienst: true, is_archived: false }, '-created_date', 200),
        staleTime: STALE.MEDIUM,
    });

    const { data: employees = [] } = useQuery({
        queryKey: ['employees'],
        queryFn: () => base44.entities.Employee.filter({ is_active: true }, 'name', 200),
        staleTime: STALE.SLOW,
    });

    const { data: clockEntries = [] } = useQuery({
        queryKey: ['zuverdienst-clock-entries'],
        queryFn: async () => {
            const recent = await base44.entities.ClockEntry.list('-clock_in', 200);
            return recent.filter(e => !!e.task_id);
        },
        staleTime: STALE.FAST,
        refetchInterval: 60000,
    });

    const updateTodo = useMutation({
        mutationFn: ({ id, data }) => base44.entities.TodoItem.update(id, data),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['zuverdienst-todos'] }),
    });

    const createClockEntry = useMutation({
        mutationFn: (data) => base44.entities.ClockEntry.create(data),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['zuverdienst-clock-entries'] }),
    });

    const updateClockEntry = useMutation({
        mutationFn: ({ id, data }) => base44.entities.ClockEntry.update(id, data),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['zuverdienst-clock-entries'] }),
    });

    const isManager = permissions.isManager;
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

    const handleClockIn = (todo) => {
        if (!currentEmployee) return;
        haptics.light();
        createClockEntry.mutate({
            employee_id: currentEmployee.id,
            employee_name: currentEmployee.name,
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
            employee_name: entry.employee_name,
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

    const visibleTodos = todos.filter(t => t.sichtbar_fuer !== 'manager' || isManager);
    const openTasks = visibleTodos.filter(t => !t.assigned_to);
    const myTasks = visibleTodos.filter(t => isMine(t));
    const otherTasks = isManager
        ? visibleTodos.filter(t => t.assigned_to && !isMine(t))
        : [];

    const card = (todo) => (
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
            onClockIn={() => handleClockIn(todo)}
            onClockOut={() => handleClockOut(todo, runningEntryOf(todo))}
        />
    );

    return (
        <div className="max-w-2xl mx-auto px-5 py-4 pb-28 md:pb-8 space-y-5">
            <div>
                <h1 className="page-title flex items-center gap-2">
                    <Coins className="w-5 h-5 text-primary" />
                    Zuverdienst
                </h1>
                <p className="page-subtitle">Bezahlte Aufgaben übernehmen und über die Stempeluhr erfassen</p>
            </div>

            <Section label="Offene Aufgaben" hint="Übernehmen und direkt einstempeln">
                {openTasks.length === 0 ? (
                    <p className="text-sm text-muted-foreground px-1">Gerade nichts offen.</p>
                ) : openTasks.map(card)}
            </Section>

            <Section label="Meine Aufgaben" hint="Nur du kannst hier stempeln">
                {myTasks.length === 0 ? (
                    <p className="text-sm text-muted-foreground px-1">Noch keine Aufgabe übernommen.</p>
                ) : myTasks.map(card)}
            </Section>

            {isManager && otherTasks.length > 0 && (
                <Section label="Zugewiesen an andere" hint="Als Manager siehst du alle Karten und kannst neu zuweisen">
                    {otherTasks.map(card)}
                </Section>
            )}

            {myTasks.some(t => runningEntryOf(t)) && (
                <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 px-1">
                    <Clock className="w-3.5 h-3.5" />
                    Laufende Stempelungen erscheinen auch in der Zeiterfassung.
                </p>
            )}
        </div>
    );
}