import React from 'react';
import { differenceInMinutes } from 'date-fns';
import { Play, Square, Check, User2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatDuration, formatEuro } from '@/lib/todoRecurrence';

const RHYTHM_LABEL = {
    wöchentlich: 'wöchentlich',
    zweiwöchentlich: 'alle 2 Wochen',
    monatlich: 'monatlich',
};

function Chip({ children, className }) {
    return <span className={cn('chip bg-surface text-muted-foreground', className)}>{children}</span>;
}

/** Eine Zuverdienst-Aufgabe: übernehmen, stempeln, Verdienst ablesen. */
export default function ZuverdienstCard({
    todo, rate, isMine, runningEntry, lastEntry, isManager, employees, onTake, onAssign, onClockIn, onClockOut,
}) {
    const runningMinutes = runningEntry ? differenceInMinutes(new Date(), new Date(runningEntry.clock_in)) : 0;
    const doneMinutes = lastEntry?.clock_out
        ? differenceInMinutes(new Date(lastEntry.clock_out), new Date(lastEntry.clock_in))
        : 0;

    return (
        <Card className="p-4 space-y-3">
            <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground leading-snug">{todo.title}</p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                    {todo.recurrence && RHYTHM_LABEL[todo.recurrence] && (
                        <Chip className="bg-primary/12 text-primary">{RHYTHM_LABEL[todo.recurrence]}</Chip>
                    )}
                    {todo.planned_duration > 0 && <Chip>~ {formatDuration(todo.planned_duration)}</Chip>}
                    <Chip>{formatEuro(rate)} / Std.</Chip>
                </div>
                {todo.assigned_to && (
                    <p className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1">
                        <User2 className="w-3 h-3" />
                        {isMine ? 'Von dir übernommen' : `Übernommen von ${todo.assigned_to}`}
                    </p>
                )}
            </div>

            {/* Laufende Stempelung */}
            {isMine && runningEntry && (
                <div className="rounded-xl bg-primary/10 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-[12px] text-primary font-medium">Läuft · {formatDuration(runningMinutes)}</span>
                    <span className="text-[12px] text-primary font-semibold tabular-nums">{formatEuro((runningMinutes / 60) * rate)}</span>
                </div>
            )}

            {/* Letzter Durchgang */}
            {!runningEntry && lastEntry?.clock_out && (
                <div className="rounded-xl bg-surface px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-muted-foreground">
                        Zuletzt {formatDuration(doneMinutes)}
                    </span>
                    <span className="text-[12px] text-foreground font-semibold tabular-nums">
                        {formatEuro((doneMinutes / 60) * rate)}
                    </span>
                </div>
            )}

            <div className="flex flex-wrap gap-2">
                {!todo.assigned_to && (
                    <Button onClick={onTake} className="h-10 flex-1">
                        <Check className="w-4 h-4 mr-1.5" />
                        Übernehmen
                    </Button>
                )}
                {isMine && !runningEntry && (
                    <Button onClick={onClockIn} className="h-10 flex-1">
                        <Play className="w-4 h-4 mr-1.5" />
                        Einstempeln
                    </Button>
                )}
                {isMine && runningEntry && (
                    <Button onClick={onClockOut} variant="outline" className="h-10 flex-1">
                        <Square className="w-4 h-4 mr-1.5" />
                        Ausstempeln
                    </Button>
                )}
                {!isMine && todo.assigned_to && !isManager && (
                    <p className="text-[11px] text-muted-foreground self-center">Nur die übernommene Person kann stempeln.</p>
                )}
            </div>

            {/* Manager: zuweisen */}
            {isManager && (
                <select
                    value={todo.assigned_to || ''}
                    onChange={e => onAssign(e.target.value)}
                    className="w-full h-10 rounded-xl border border-input bg-background px-3 text-sm text-foreground"
                >
                    <option value="">Nicht zugewiesen</option>
                    {employees.map(emp => (
                        <option key={emp.id} value={emp.name}>{emp.name}</option>
                    ))}
                </select>
            )}
        </Card>
    );
}