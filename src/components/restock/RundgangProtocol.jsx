import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format, subDays } from 'date-fns';
import { de } from 'date-fns/locale';
import { base44 } from '@/api/base44Client';
import { QK } from '@/lib/queryKeys';
import { STALE } from '@/lib/queryUtils';
import { usePermissions } from '@/components/auth/usePermissions';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { ClipboardList, ChevronDown } from 'lucide-react';
import RundgangDayNotes from '@/components/restock/RundgangDayNotes';

const DAYS = 14;

const STATUS = {
    done: { label: 'abgeschlossen', className: 'bg-status-ok/10 text-status-ok dark:text-status-ok' },
    running: { label: 'gestartet, nicht abgeschlossen', className: 'bg-status-warn/10 text-status-warn dark:text-status-warn' },
    missing: { label: 'nicht gestartet', className: 'bg-muted text-muted-foreground/60' },
};

function statusOf(session) {
    if (!session) return 'missing';
    return session.is_completed ? 'done' : 'running';
}

/** Bemerkungen des Tages: { [assignmentId]: 'Bemerkung' } */
function parseNotes(notes) {
    try { return notes ? JSON.parse(notes) : {}; } catch { return {}; }
}

/** Rundgang-Protokoll der letzten 14 Tage — nur Manager/Inhaber. */
export default function RundgangProtocol() {
    const { isManager } = usePermissions();
    const [open, setOpen] = useState(false);
    const [expandedDay, setExpandedDay] = useState(null);
    const from = format(subDays(new Date(), DAYS - 1), 'yyyy-MM-dd');

    const { data: sessions = [], isLoading } = useQuery({
        queryKey: QK.rundgangSessions(DAYS),
        queryFn: async () => {
            const page = await base44.entities.RundgangSession.filter(
                { date: { $gte: from } },
                { sort: '-date', limit: 60 }
            );
            return page?.items || [];
        },
        enabled: isManager,
        staleTime: STALE.MEDIUM,
    });

    const days = useMemo(() => {
        const byDate = new Map(sessions.map(s => [s.date, s]));
        return Array.from({ length: DAYS }, (_, i) => {
            const d = subDays(new Date(), i);
            const key = format(d, 'yyyy-MM-dd');
            return { key, date: d, session: byDate.get(key) || null };
        });
    }, [sessions]);

    if (!isManager) return null;

    const completedCount = days.filter(d => d.session?.is_completed).length;

    return (
        <Card className="overflow-hidden border-border/50">
            <button
                type="button"
                onClick={() => setOpen(prev => !prev)}
                aria-expanded={open}
                className={cn(
                    'w-full flex items-center gap-2.5 px-3 py-2.5 bg-muted/20 text-left transition-colors hover:bg-accent/40 active:bg-accent/60',
                    open && 'border-b border-border/40'
                )}
            >
                <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <ClipboardList className="w-4 h-4 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground">Rundgang-Protokoll</p>
                    <p className="text-[10px] text-muted-foreground">
                        Letzte {DAYS} Tage · {completedCount} abgeschlossen
                    </p>
                </div>
                <ChevronDown
                    className={cn(
                        'w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-200',
                        !open && '-rotate-90'
                    )}
                />
            </button>

            {!open ? null : isLoading ? (
                <p className="px-3 py-6 text-center text-xs text-muted-foreground">Lade Protokoll…</p>
            ) : (
                <>
                    {/* Mobile: kompakte Liste */}
                    <div className="md:hidden divide-y divide-border/30">
                        {days.map(({ key, date, session }) => {
                            const status = statusOf(session);
                            const meta = STATUS[status];
                            const dayOpen = expandedDay === key;
                            return (
                                <div key={key} className={cn(status === 'missing' && 'opacity-50')}>
                                    <button
                                        type="button"
                                        onClick={() => setExpandedDay(dayOpen ? null : key)}
                                        className="w-full flex items-center gap-2.5 px-3 py-2 text-left active:bg-accent/40"
                                    >
                                        <div className="w-12 shrink-0">
                                            <p className="text-[11px] font-bold text-foreground leading-tight">{format(date, 'dd.MM.')}</p>
                                            <p className="text-[10px] text-muted-foreground leading-tight">{format(date, 'EE', { locale: de })}</p>
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-xs font-medium text-foreground truncate">
                                                {session ? session.started_by_name || 'Unbekannt' : '–'}
                                            </p>
                                            <p className="text-[10px] text-muted-foreground truncate">
                                                {session
                                                    ? `${session.slots_changed ?? 0} von ${session.slots_total ?? 0} Fächern geändert`
                                                    : 'kein Rundgang erfasst'}
                                            </p>
                                        </div>
                                        <span className={cn('shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-semibold', meta.className)}>
                                            {status === 'running' ? 'gestartet' : status === 'done' ? 'abgeschlossen' : 'nicht gestartet'}
                                        </span>
                                        <ChevronDown className={cn('w-3.5 h-3.5 shrink-0 text-muted-foreground transition-transform', !dayOpen && '-rotate-90')} />
                                    </button>
                                    {dayOpen && (
                                        <div className="px-3 pb-2">
                                            <RundgangDayNotes date={key} notes={parseNotes(session?.notes)} />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {/* Desktop: Tabelle */}
                    <table className="hidden md:table w-full text-xs">
                        <thead>
                            <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground border-b border-border/40">
                                <th className="px-3 py-2 font-semibold">Datum</th>
                                <th className="px-3 py-2 font-semibold">Wochentag</th>
                                <th className="px-3 py-2 font-semibold">Gestartet von</th>
                                <th className="px-3 py-2 font-semibold">Fächer geändert</th>
                                <th className="px-3 py-2 font-semibold">Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border/30">
                            {days.map(({ key, date, session }) => {
                                const status = statusOf(session);
                                const meta = STATUS[status];
                                const dayOpen = expandedDay === key;
                                return (
                                    <Fragment key={key}>
                                    <tr
                                        onClick={() => setExpandedDay(dayOpen ? null : key)}
                                        className={cn('cursor-pointer hover:bg-accent/40', status === 'missing' && 'opacity-50')}
                                    >
                                        <td className="px-3 py-2 font-medium text-foreground">{format(date, 'dd.MM.yyyy')}</td>
                                        <td className="px-3 py-2 text-muted-foreground">{format(date, 'EEEE', { locale: de })}</td>
                                        <td className="px-3 py-2 text-foreground">{session ? session.started_by_name || 'Unbekannt' : '–'}</td>
                                        <td className="px-3 py-2 text-muted-foreground">
                                            {session ? `${session.slots_changed ?? 0} von ${session.slots_total ?? 0}` : '–'}
                                        </td>
                                        <td className="px-3 py-2">
                                            <span className={cn('rounded-md px-1.5 py-0.5 text-[10px] font-semibold', meta.className)}>
                                                {meta.label}
                                            </span>
                                        </td>
                                    </tr>
                                    {dayOpen && (
                                        <tr>
                                            <td colSpan={5} className="px-3 pb-2">
                                                <RundgangDayNotes date={key} notes={parseNotes(session?.notes)} />
                                            </td>
                                        </tr>
                                    )}
                                    </Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </>
            )}
        </Card>
    );
}