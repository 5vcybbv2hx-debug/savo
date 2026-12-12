import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { getBusinessDay } from '@/lib/businessDay';
import { STALE } from '@/lib/queryUtils';
import { usePermissions } from '@/components/auth/usePermissions';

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
 * Kompakte Zeile auf der Heute-Seite: wer ist gerade im Dienst, wer hat
 * heute (Geschäftstag 05:00–05:00) schon abgestempelt. Nur Anzeige.
 */
export default function TeamClockRow() {
    const permissions = usePermissions();
    const canSee = permissions.canViewShifts || permissions.canViewTimeTracking;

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

    const { onDuty, clockedOut } = useMemo(() => {
        const employeesById = Object.fromEntries(employees.map(e => [e.id, e]));

        // Nur Einträge des heutigen Geschäftstags, neueste zuerst
        const todays = entries
            .filter(e => {
                if (!e.clock_in) return false;
                const t = new Date(e.clock_in);
                return t >= dayStart && t < dayEnd;
            })
            .sort((a, b) => new Date(b.clock_in) - new Date(a.clock_in));

        // Pro Person zählt der letzte Eintrag: offen = im Dienst, geschlossen = abgestempelt
        const latestByEmployee = new Map();
        todays.forEach(entry => {
            const key = entry.employee_id || entry.employee_name;
            if (!latestByEmployee.has(key)) latestByEmployee.set(key, entry);
        });

        const open = [];
        const closed = [];
        latestByEmployee.forEach(entry => {
            (entry.clock_out ? closed : open).push(displayName(entry, employeesById));
        });

        const sortNames = arr => [...new Set(arr)].sort((a, b) => a.localeCompare(b, 'de'));
        return { onDuty: sortNames(open), clockedOut: sortNames(closed) };
    }, [entries, employees, today]);

    if (!canSee) return null;
    if (onDuty.length === 0 && clockedOut.length === 0) return null;

    return (
        <Link
            to="/TimeTracking"
            className="block rounded-2xl border border-border/50 bg-card px-3 py-3 transition-transform active:scale-[0.99]"
        >
            <div className="flex items-start gap-2">
                <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1">
                    {onDuty.length > 0 && (
                        <div className="flex items-start gap-2">
                            <span className="w-2 h-2 rounded-full bg-status-ok shrink-0 mt-[5px]" />
                            <p className="text-[13.5px] leading-snug text-foreground">
                                <span className="text-muted-foreground">Im Dienst: </span>
                                {nameList(onDuty)}
                            </p>
                        </div>
                    )}
                    {clockedOut.length > 0 && (
                        <div className="flex items-start gap-2">
                            <span className="w-2 h-2 rounded-full bg-muted-foreground/40 shrink-0 mt-[5px]" />
                            <p className="text-[13.5px] leading-snug text-muted-foreground">
                                Abgestempelt: {nameList(clockedOut)}
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </Link>
    );
}