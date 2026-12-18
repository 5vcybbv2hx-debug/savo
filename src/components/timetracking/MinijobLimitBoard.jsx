import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { createPageUrl } from '@/utils';
import { format, parseISO, getDaysInMonth, differenceInCalendarDays, endOfMonth, startOfDay } from 'date-fns';
import { de } from 'date-fns/locale';
import { monthEarnings, usageOf, limitForMonth } from '@/lib/minijobCalc';
import { usePayroll } from '@/lib/payroll';
import { useMonthEntries } from '@/components/timetracking/MinijobLimitCards';

const euro = (value) => `${(Number(value) || 0).toFixed(2).replace('.', ',')} €`;

const toneDot = { ok: 'bg-status-ok', warn: 'bg-status-warn', over: 'bg-destructive' };
const toneText = { ok: 'text-status-ok', warn: 'text-status-warn', over: 'text-destructive' };

/** Prognose zum Monatsende — linear aus dem bisherigen Verdienst des Monats */
function forecastOf(earnings, month) {
    const start = parseISO(`${month}-01`);
    const end = endOfMonth(start);
    const today = startOfDay(new Date());
    const days = getDaysInMonth(start);
    if (end < today) return earnings;   // Monat ist abgeschlossen
    if (start > today) return 0;        // Monat liegt noch vor uns
    const elapsed = Math.min(differenceInCalendarDays(today, start) + 1, days);
    return Math.round((earnings / elapsed) * days * 100) / 100;
}

/** Kompakte Team-Karte: Minijob-Grenze je Minijobber, engster Fall oben */
export default function MinijobLimitBoard({ month }) {
    const navigate = useNavigate();
    const { getBaseRate } = usePayroll();

    // Gleiche Queries wie MinijobTeamSummary — kein zweiter Abruf derselben Daten.
    const { data: employees = [] } = useQuery({
        queryKey: ['minijob-team-employees'],
        queryFn: () => base44.entities.Employee.filter({ is_active: true }, 'name', 200),
        staleTime: 60 * 1000,
    });
    const { data: entries = [] } = useMonthEntries(month, ['minijob-team', month]);

    const minijobber = employees.filter((e) => e.contract_type === 'Minijob');
    if (minijobber.length === 0) return null;

    const limit = limitForMonth(month);
    const rows = minijobber
        .map((employee) => {
            const earnings = monthEarnings(
                entries.filter((e) => e.employee_id === employee.id),
                employee,
                month,
                getBaseRate(employee.id, employee)
            );
            const { rest, tone } = usageOf(earnings, limit);
            return {
                id: employee.id,
                name: employee.short_name || employee.name || 'Ohne Namen',
                earnings,
                rest,
                tone,
                forecast: forecastOf(earnings, month),
            };
        })
        .sort((a, b) => a.rest - b.rest);

    return (
        <Card className="p-4 bg-card border-border/50 mb-4">
            <div className="flex items-start justify-between gap-2 mb-2">
                <div className="min-w-0">
                    <p className="text-[13.5px] font-medium text-foreground">Minijob-Grenze</p>
                    <p className="text-[11.5px] text-muted-foreground mt-0.5">
                        {format(parseISO(`${month}-01`), 'MMMM yyyy', { locale: de })} · {minijobber.length} Minijobber
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => navigate(createPageUrl('MinijobCheck'))}
                    className="ghost-link text-[11.5px] shrink-0"
                >
                    Details
                </button>
            </div>

            <div className={rows.length > 6 ? 'max-h-[268px] overflow-y-auto pr-1' : ''}>
                {rows.map((row) => (
                    <div
                        key={row.id}
                        className="flex items-center gap-2 py-1.5 border-b border-border/40 last:border-0"
                    >
                        <span className={`w-2 h-2 rounded-full shrink-0 ${toneDot[row.tone]}`} />
                        <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-medium text-foreground truncate">{row.name}</p>
                            <p className="text-[11px] text-muted-foreground tabular-nums">
                                {euro(row.earnings)} von {euro(limit)} · Prognose {euro(row.forecast)}
                            </p>
                        </div>
                        <div className="text-right shrink-0">
                            <p className={`text-[13px] font-semibold tabular-nums ${toneText[row.tone]}`}>
                                {row.rest < 0 ? `−${euro(Math.abs(row.rest))}` : euro(row.rest)}
                            </p>
                            <p className="text-[10.5px] text-muted-foreground">Rest</p>
                        </div>
                    </div>
                ))}
            </div>
        </Card>
    );
}