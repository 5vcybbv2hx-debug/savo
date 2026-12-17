import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { fetchUntilDateCovered } from '@/lib/adaptiveFetch';
import {
    minijobLimit,
    MINIJOB_TOLERANT_MONTHS,
    MINIJOB_ANNUAL_FACTOR,
} from '@/lib/minijobLimits';
import { ChevronLeft, ChevronRight, Wallet } from 'lucide-react';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { usePermissions } from '@/components/auth/usePermissions';
import { usePayroll } from '@/lib/payroll';

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const euro = (value) => `${(Number(value) || 0).toFixed(2).replace('.', ',')} €`;
const hours = (value) => `${(Number(value) || 0).toFixed(1).replace('.', ',')} Std.`;

/** Stunden aus HH:MM bis HH:MM, über Mitternacht korrekt */
function shiftHours(start, end) {
    if (!start || !end) return 0;
    const [sh, sm] = String(start).split(':').map(Number);
    const [eh, em] = String(end).split(':').map(Number);
    if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
    let minutes = eh * 60 + em - (sh * 60 + sm);
    if (minutes < 0) minutes += 24 * 60;
    return minutes / 60;
}

function monthLabel(month) {
    const [y, m] = month.split('-').map(Number);
    return format(new Date(y, m - 1, 1), 'MMMM yyyy', { locale: de });
}

function shiftMonth(month, delta) {
    const [y, m] = month.split('-').map(Number);
    return format(new Date(y, m - 1 + delta, 1), 'yyyy-MM');
}

function statusOf(ratio) {
    if (ratio > 1) return { chip: 'bg-destructive/15 text-destructive', bar: 'bg-destructive' };
    if (ratio >= 0.9) return { chip: 'bg-status-warn/15 text-status-warn', bar: 'bg-status-warn' };
    return { chip: 'bg-status-ok/15 text-status-ok', bar: 'bg-status-ok' };
}

export default function MinijobCheck() {
    const permissions = usePermissions();
    if (!permissions.canViewMinijob) return null;
    return <MinijobCheckInner />;
}

function MinijobCheckInner() {
    const currentMonth = format(new Date(), 'yyyy-MM');
    const [month, setMonth] = useState(currentMonth);

    const year = Number(month.slice(0, 4));
    const limit = minijobLimit(year);
    const annualLimit = limit * MINIJOB_ANNUAL_FACTOR;
    const today = format(new Date(), 'yyyy-MM-dd');
    const monthEnd = format(new Date(year, Number(month.slice(5, 7)), 0), 'yyyy-MM-dd');

    const { data: employees = [], isPending: employeesPending } = useQuery({
        queryKey: ['minijob-employees'],
        queryFn: () => base44.entities.Employee.filter({ is_active: true }, 'name', 200),
        staleTime: 5 * 60 * 1000,
    });

    const { data: timeEntries = [], isPending: entriesPending } = useQuery({
        queryKey: ['minijob-timeentries', year],
        queryFn: () =>
            fetchUntilDateCovered(
                (limitValue) => base44.entities.TimeEntry.list('-date', limitValue),
                `${year}-01-01`,
                `${year}-12-31`
            ),
        staleTime: 5 * 60 * 1000,
    });

    const { data: shifts = [], isPending: shiftsPending } = useQuery({
        queryKey: ['minijob-shifts'],
        queryFn: () => base44.entities.Shift.list('-date', 500),
        staleTime: 5 * 60 * 1000,
    });

    // Lohnsatz zentral aus EmployeePayroll (Fallback Employee.hourly_rate → 16 €).
    const { getRate, getBaseRate, hasRate } = usePayroll();

    const rows = useMemo(() => {
        const minijobber = employees.filter((e) => e.contract_type === 'Minijob');

        const list = minijobber.map((employee) => {
            const rate = getBaseRate(employee.id, employee);
            const rateKnown = hasRate(employee.id, employee);
            const entries = timeEntries.filter((t) => t.employee_id === employee.id);

            const monthEntries = entries.filter((t) => t.date?.startsWith(month));
            const monthHours = monthEntries.reduce((sum, t) => sum + (Number(t.total_hours) || 0), 0);
            const earnings = round2(monthEntries.reduce(
                (sum, t) => sum + (Number(t.total_hours) || 0) * getRate(employee.id, t.date, employee),
                0
            ));

            const earningsByMonth = {};
            entries.forEach((t) => {
                const key = t.date?.slice(0, 7);
                if (!key) return;
                earningsByMonth[key] =
                    (earningsByMonth[key] || 0) + (Number(t.total_hours) || 0) * getRate(employee.id, t.date, employee);
            });
            const yearEarnings = round2(Object.values(earningsByMonth).reduce((sum, v) => sum + v, 0));
            const monthsOver = Object.values(earningsByMonth).filter((v) => round2(v) > limit).length;

            let forecast = null;
            if (month === currentMonth) {
                const plannedEarnings = shifts
                    .filter((s) => s.employee_id === employee.id && s.date >= today && s.date <= monthEnd)
                    .reduce(
                        (sum, s) =>
                            sum + shiftHours(s.start_time, s.end_time) * getRate(employee.id, s.date, employee),
                        0
                    );
                forecast = round2(earnings + plannedEarnings);
            }

            return {
                id: employee.id,
                name: employee.short_name || employee.name || 'Ohne Namen',
                rate,
                rateKnown,
                monthHours,
                earnings,
                rest: round2(limit - earnings),
                ratio: limit > 0 ? earnings / limit : 0,
                forecast,
                yearEarnings,
                monthsOver,
            };
        });

        return list.sort((a, b) => {
            const aOver = a.earnings > limit ? 1 : 0;
            const bOver = b.earnings > limit ? 1 : 0;
            return bOver - aOver || b.ratio - a.ratio;
        });
    }, [employees, timeEntries, shifts, getRate, getBaseRate, hasRate, month, currentMonth, limit, today, monthEnd]);

    const isLoading = employeesPending || entriesPending || shiftsPending;

    return (
        <div className="max-w-2xl mx-auto px-5 py-4">
            <div className="mb-4">
                <h1 className="page-title">Minijob-Check</h1>
                <p className="page-subtitle">Monatsverdienst gegen die Verdienstgrenze</p>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-card px-2 py-1.5 mb-2">
                <button
                    type="button"
                    onClick={() => setMonth(shiftMonth(month, -1))}
                    aria-label="Vorheriger Monat"
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                >
                    <ChevronLeft className="w-4 h-4" />
                </button>
                <p className="text-[13.5px] font-medium text-foreground">{monthLabel(month)}</p>
                <button
                    type="button"
                    onClick={() => month < currentMonth && setMonth(shiftMonth(month, 1))}
                    disabled={month >= currentMonth}
                    aria-label="Nächster Monat"
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors disabled:opacity-30 disabled:pointer-events-none"
                >
                    <ChevronRight className="w-4 h-4" />
                </button>
            </div>

            <p className="text-[11.5px] text-muted-foreground mb-4">
                Grenze 2026: {minijobLimit(2026)} € im Monat · 2027: {minijobLimit(2027)} € · bis zu{' '}
                {MINIJOB_TOLERANT_MONTHS} Monate im Jahr dürfen unvorhersehbar darüber liegen
            </p>

            {isLoading && (
                <div className="space-y-3">
                    {[0, 1].map((i) => (
                        <div key={i} className="rounded-2xl border border-border bg-card p-4 space-y-2.5">
                            <div className="h-4 w-32 rounded bg-surface" />
                            <div className="h-1.5 w-full rounded bg-surface" />
                            <div className="h-3 w-48 rounded bg-surface" />
                        </div>
                    ))}
                </div>
            )}

            {!isLoading && rows.length === 0 && (
                <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
                    <Wallet className="w-10 h-10 text-muted-foreground/40" />
                    <p className="text-sm font-medium text-foreground">Keine Minijobber hinterlegt</p>
                    <p className="text-xs text-muted-foreground max-w-xs">
                        Bei den Mitarbeitern muss das Vertragsmodell auf „Minijob" gesetzt sein.
                    </p>
                </div>
            )}

            {!isLoading && rows.length > 0 && (
                <div className="space-y-3">
                    {rows.map((row) => {
                        const status = statusOf(row.ratio);
                        const width = Math.min(100, Math.round(row.ratio * 100));
                        const forecastOver = row.forecast != null && row.forecast > limit;

                        const yearChip =
                            row.monthsOver === 0
                                ? { text: 'innerhalb der Toleranz', cls: 'bg-status-ok/15 text-status-ok' }
                                : row.monthsOver <= MINIJOB_TOLERANT_MONTHS
                                    ? {
                                        text: `${row.monthsOver} ${row.monthsOver === 1 ? 'Monat' : 'Monate'} über der Grenze — Toleranz ausgeschöpft`,
                                        cls: 'bg-status-warn/15 text-status-warn',
                                    }
                                    : { text: 'Toleranz überschritten', cls: 'bg-destructive/15 text-destructive' };

                        return (
                            <div key={row.id} className="rounded-2xl border border-border bg-card p-4">
                                <div className="flex items-center justify-between gap-3">
                                    <p className="text-sm font-semibold text-foreground truncate">{row.name}</p>
                                    <span className={`chip shrink-0 ${status.chip}`}>
                                        {Math.round(row.ratio * 100)} %
                                    </span>
                                </div>

                                <div className="h-1.5 rounded-full bg-secondary overflow-hidden mt-2.5">
                                    <div className={`h-full rounded-full ${status.bar}`} style={{ width: `${width}%` }} />
                                </div>

                                <p className="text-[13px] font-medium text-foreground tabular-nums mt-2.5">
                                    Verdienst {euro(row.earnings)} von {euro(limit)}
                                </p>
                                <p className="text-[11.5px] text-muted-foreground tabular-nums mt-0.5">
                                    Rest {euro(row.rest)} · {hours(row.monthHours)}
                                </p>
                                {!row.rateKnown && (
                                    <p className="text-[11px] text-muted-foreground mt-1">
                                        Lohnsatz fehlt — gerechnet mit 16 €
                                    </p>
                                )}

                                {row.forecast != null && (
                                    <div className="mt-1.5">
                                        <p className="text-[11.5px] text-muted-foreground tabular-nums">
                                            Prognose bis Monatsende: {euro(row.forecast)}
                                        </p>
                                        {forecastOver && (
                                            <p className="text-[11.5px] text-status-warn mt-0.5">
                                                Grenze wird voraussichtlich überschritten
                                            </p>
                                        )}
                                    </div>
                                )}

                                <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-border/50">
                                    <span className={`chip ${yearChip.cls}`}>{yearChip.text}</span>
                                    <span className="text-[11.5px] text-muted-foreground tabular-nums shrink-0">
                                        Jahr {euro(row.yearEarnings)} von {euro(annualLimit)}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}