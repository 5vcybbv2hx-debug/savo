import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { fetchUntilDateCovered } from '@/lib/adaptiveFetch';
import { Card } from '@/components/ui/card';
import { createPageUrl } from '@/utils';
import { format, parseISO, endOfMonth } from 'date-fns';
import { monthEarnings, usageOf, limitForMonth } from '@/lib/minijobCalc';
import { usePayroll } from '@/lib/payroll';

const euro = (value) => `${(Number(value) || 0).toFixed(2).replace('.', ',')} €`;
const plain = (value) => `${Number(value) || 0}`;

const monthRange = (month) => ({
    from: `${month}-01`,
    to: format(endOfMonth(parseISO(`${month}-01`)), 'yyyy-MM-dd'),
});

const toneBar = {
    ok: 'bg-status-ok',
    warn: 'bg-status-warn',
    over: 'bg-destructive',
};

export const useMonthEntries = (month, key, enabled = true) => {
    const { from, to } = monthRange(month);
    return useQuery({
        queryKey: key,
        queryFn: () => fetchUntilDateCovered((limit) => base44.entities.TimeEntry.list('-date', limit), from, to),
        enabled,
        staleTime: 60 * 1000,
    });
};

/** Eigene Minijob-Grenze für den gewählten Monat */
export function MinijobSelfStrip({ employee, month }) {
    const isMinijob = employee?.contract_type === 'Minijob';
    const { data: entries = [] } = useMonthEntries(month, ['minijob-self', employee?.id, month], isMinijob);
    const { getBaseRate } = usePayroll();

    if (!isMinijob) return null;

    const mine = entries.filter((e) => e.employee_id === employee.id);
    const earnings = monthEarnings(mine, employee, month, getBaseRate(employee?.id, employee));
    const limit = limitForMonth(month);
    const { ratio, rest, tone } = usageOf(earnings, limit);
    const width = Math.min(100, Math.round(ratio * 100));

    return (
        <Card className="p-4 bg-card border-border/50 mb-4">
            <p className="text-[11.5px] text-muted-foreground">Minijob-Grenze</p>
            <p className="text-2xl font-bold text-foreground tabular-nums mt-0.5">{euro(earnings)}</p>
            <p className="text-[11.5px] text-muted-foreground tabular-nums mt-0.5">
                von {plain(limit)} € · Rest {euro(rest)}
            </p>
            <div className="h-1.5 rounded-full bg-secondary overflow-hidden mt-2.5">
                <div className={`h-full rounded-full ${toneBar[tone]}`} style={{ width: `${width}%` }} />
            </div>
            {tone === 'over' && (
                <p className="text-[11.5px] text-destructive mt-2">
                    Grenze überschritten — melde dich bei der Geschäftsführung
                </p>
            )}
        </Card>
    );
}

/** Team-Übersicht: wie viele Minijobber über der Monatsgrenze liegen */
export function MinijobTeamSummary({ month }) {
    const navigate = useNavigate();
    const { getBaseRate } = usePayroll();

    const { data: employees = [] } = useQuery({
        queryKey: ['minijob-team-employees'],
        queryFn: () => base44.entities.Employee.filter({ is_active: true }, 'name', 200),
        staleTime: 60 * 1000,
    });

    const { data: entries = [] } = useMonthEntries(month, ['minijob-team', month]);

    const minijobber = employees.filter((e) => e.contract_type === 'Minijob');
    if (minijobber.length === 0) return null;

    const limit = limitForMonth(month);
    const over = minijobber
        .map((employee) => ({
            name: employee.short_name || employee.name || 'Ohne Namen',
            earnings: monthEarnings(entries.filter((e) => e.employee_id === employee.id), employee, month, getBaseRate(employee.id, employee)),
        }))
        .filter((row) => row.earnings > limit)
        .sort((a, b) => b.earnings - a.earnings);

    const shown = over.slice(0, 5);
    const more = over.length - shown.length;

    return (
        <div className="mt-2 flex items-start justify-between gap-3">
            <div className="min-w-0">
                <p className="text-[12px] text-foreground">
                    Minijob:{' '}
                    {over.length > 0 ? (
                        <span className="font-semibold text-destructive tabular-nums">
                            {over.length} von {minijobber.length} über der Grenze
                        </span>
                    ) : (
                        <span className="font-semibold text-status-ok">alle innerhalb der Grenze</span>
                    )}
                </p>
                {over.length > 0 && (
                    <p className="text-[11px] text-muted-foreground tabular-nums mt-0.5">
                        {shown.map((row) => `${row.name} ${euro(row.earnings)}`).join(' · ')}
                        {more > 0 ? ` · +${more} weitere` : ''}
                    </p>
                )}
            </div>
            <button
                type="button"
                onClick={() => navigate(createPageUrl('MinijobCheck'))}
                className="text-[11px] font-medium text-primary shrink-0 hover:opacity-80 transition-opacity"
            >
                Minijob-Check
            </button>
        </div>
    );
}