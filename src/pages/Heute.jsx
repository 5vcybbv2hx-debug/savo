import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { format, subDays, parseISO } from 'date-fns';
import { de } from 'date-fns/locale';
import {
    Ticket, Users, Siren, ClipboardList, Megaphone, Phone, RefreshCw,
    Sparkles, TrendingDown, Boxes, ReceiptText, Newspaper, MessageSquare,
    BookOpen, Clock, Calendar, Euro, LayoutDashboard, ArrowLeftRight, PenLine,
} from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { usePermissions } from '@/components/auth/usePermissions';
import { useCurrentEmployee } from '@/hooks/useCurrentEmployee';
import { isTaskDueToday } from '@/lib/cleaningSchedule';
import { isDueToday, isRecurring } from '@/lib/todoRecurrence';
import { getBusinessDay } from '@/lib/businessDay';
import { countOpenRestockArticles } from '@/lib/restockNeed';
import { STALE } from '@/lib/queryUtils';
import { createPageUrl } from '@/utils';
import StampButton from '@/components/heute/StampButton';
import ShiftCard from '@/components/heute/ShiftCard';
import TeamClockRow from '@/components/heute/TeamClockRow';
import HeuteRow from '@/components/heute/HeuteRow';
import HeuteTiles from '@/components/heute/HeuteTiles';
import NoteToBossSheet from '@/components/heute/NoteToBossSheet';
import TeamNotesSheet from '@/components/news/TeamNotesSheet';
import CallHub from '@/components/emergency/CallHub';
import OlliAssistant from '@/components/olli/OlliAssistant';
import OlliBubble from '@/components/olli/OlliBubble';
import IncognitoToggle from '@/components/money/IncognitoToggle';

/** Info vom Chef nur zeigen, wenn aktiv, nicht erledigt und im Anzeigefenster. */
function isNewsVisible(item, now = new Date()) {
    if (!item.is_active) return false;
    if (item.is_completed) return false;
    if (item.show_from && now < new Date(item.show_from)) return false;
    if (item.show_until && now > new Date(item.show_until)) return false;
    return true;
}

function Section({ label, children }) {
    return (
        <section className="pt-1">
            <p className="text-[11.5px] font-medium uppercase tracking-wide text-muted-foreground px-1 mb-2">
                {label}
            </p>
            <div className="space-y-2">{children}</div>
        </section>
    );
}

export default function Heute() {
    const permissions = usePermissions();
    const { data: currentEmployee } = useCurrentEmployee();
    const [noteOpen, setNoteOpen] = useState(false);
    const [notesOpen, setNotesOpen] = useState(false);
    const [callOpen, setCallOpen] = useState(false);
    const [olliOpen, setOlliOpen] = useState(false);
    const navigate = useNavigate();

    // Geschäftstag der Bar (05:00–05:00): nach Mitternacht gehört die Schicht
    // vom Abend davor noch zu "heute".
    const today = getBusinessDay();
    const yesterday = getBusinessDay(subDays(new Date(), 1));
    const weekAgo = format(subDays(parseISO(today), 7), 'yyyy-MM-dd');
    const isManager = permissions.isManager;

    const { data: user } = useQuery({
        queryKey: ['user'],
        queryFn: () => base44.auth.me(),
        staleTime: STALE.SLOW,
    });

    const { data: employees = [] } = useQuery({
        queryKey: ['employees'],
        queryFn: () => base44.entities.Employee.filter({ is_active: true }),
        staleTime: STALE.SLOW,
    });

    // ── Schicht heute ────────────────────────────────────────────────────────
    const { data: todayShifts = [] } = useQuery({
        queryKey: ['heute-shifts', today],
        queryFn: () => base44.entities.Shift.filter({ date: today }),
        staleTime: STALE.MEDIUM,
        enabled: permissions.canViewShifts,
    });

    // Verantwortliche Person aus dem Stationsplan (nur wenn abweichend von mir)
    const { data: responsible } = useQuery({
        queryKey: ['heute-verantwortlich', today, currentEmployee?.id],
        queryFn: async () => {
            const plans = await base44.entities.Stationsplan.filter({ date: today });
            if (plans.length === 0) return null;
            const assignments = await base44.entities.StationAssignment.filter({
                stationsplan_id: { $in: plans.map(p => p.id) },
            });
            const managerIds = new Set(employees.filter(e => e.role === 'Manager').map(e => e.id));
            const lead = assignments.find(a => /verantwort|leitung/i.test(`${a.role || ''} ${a.secondary_role || ''}`))
                || assignments.find(a => managerIds.has(a.employee_id));
            if (!lead || lead.employee_id === currentEmployee?.id) return null;
            return lead.employee_name || null;
        },
        staleTime: STALE.MEDIUM,
        enabled: permissions.canViewShifts && !!currentEmployee && employees.length > 0,
    });

    // ── JETZT ────────────────────────────────────────────────────────────────
    const { data: todayReservations = [] } = useQuery({
        queryKey: ['heute-reservations', today],
        queryFn: () => base44.entities.Reservation.filter({ date: today, is_archived: false }),
        staleTime: STALE.MEDIUM,
        enabled: permissions.canViewReservations,
    });

    const { data: openTodos = [] } = useQuery({
        queryKey: ['heute-todos'],
        queryFn: () => base44.entities.TodoItem.filter({ status: 'offen', is_archived: false }),
        staleTime: STALE.MEDIUM,
        enabled: permissions.canViewTodos,
    });

    const { data: news = [] } = useQuery({
        queryKey: ['heute-news'],
        queryFn: () => base44.entities.NewsItem.filter({ is_active: true }, '-created_date', 20),
        staleTime: STALE.MEDIUM,
        enabled: permissions.canViewTodos,
    });

    // ── AM ENDE DER SCHICHT ──────────────────────────────────────────────────
    const { data: openRestock = [] } = useQuery({
        queryKey: ['dashboard-restock', today],
        queryFn: () => base44.entities.RestockItem.filter({ date: { $gte: today }, is_completed: false }),
        staleTime: STALE.MEDIUM,
        refetchInterval: false,
        enabled: permissions.canViewRestock,
    });

    const { data: cleaningTasks = [] } = useQuery({
        queryKey: ['cleaning'],
        queryFn: () => base44.entities.CleaningTask.filter({ is_active: true }, 'area', 200),
        staleTime: STALE.MEDIUM,
        enabled: permissions.canViewCleaning,
    });

    const { data: yesterdayRevenue = [] } = useQuery({
        queryKey: ['heute-revenue-yesterday', yesterday],
        queryFn: () => base44.entities.DailyRevenue.filter({ date: yesterday }),
        staleTime: STALE.MEDIUM,
        enabled: permissions.canViewAccounting,
    });

    // ── VOM TEAM (Manager) ───────────────────────────────────────────────────
    const { data: meetings = [] } = useQuery({
        queryKey: ['heute-meetings'],
        queryFn: () => base44.entities.TeamMeetingSchedule.list('date', 50),
        staleTime: STALE.SLOW,
        enabled: isManager,
    });

    const { data: meetingTopics = [] } = useQuery({
        queryKey: ['heute-meeting-topics'],
        queryFn: () => base44.entities.TeamMeetingTopic.filter({ status: 'offen', is_archived: false }),
        staleTime: STALE.MEDIUM,
        enabled: isManager,
    });

    const { data: wastage = [] } = useQuery({
        queryKey: ['heute-wastage', weekAgo],
        queryFn: () => base44.entities.Wastage.filter({ date: { $gte: weekAgo } }),
        staleTime: STALE.MEDIUM,
        enabled: isManager,
    });

    const myShift = todayShifts.find(s => s.employee_id === currentEmployee?.id) || null;
    const colleagues = useMemo(
        () => todayShifts.filter(s => s.employee_id !== currentEmployee?.id).map(s => s.employee_name).filter(Boolean),
        [todayShifts, currentEmployee?.id]
    );

    // Aufgaben, die HEUTE fällig sind — gefiltert nach Sichtbarkeit des Nutzers.
    // Einmalig: due_date = heute · wiederkehrend: isDueToday (nächster Termin erreicht).
    const seesAllTodos = permissions.isAdmin || permissions.isManager;
    const currentName = currentEmployee?.name || user?.full_name || null;
    const todayTodos = useMemo(() => openTodos.filter(todo => {
        const recurring = isRecurring(todo);
        if (recurring ? !isDueToday(todo, today) : todo.due_date !== today) return false;
        if (todo.sichtbar_fuer === 'manager' && !seesAllTodos) return false;
        if (seesAllTodos) return true;
        const assignees = todo.assigned_to_names?.length > 0
            ? todo.assigned_to_names
            : todo.assigned_to ? [todo.assigned_to] : [];
        return assignees.includes(currentName) || recurring;
    }), [openTodos, today, seesAllTodos, currentName]);

    const dueCleaningTasks = cleaningTasks.filter(t => isTaskDueToday(t, today));
    const cleaningDone = dueCleaningTasks.filter(t => t.is_completed).length;

    const newsVisible = news.filter(n => isNewsVisible(n));
    const bossInfo = newsVisible[0] || null;

    const nextMeeting = meetings
        .filter(m => m.date >= today)
        .sort((a, b) => `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`))[0] || null;

    const manager = employees.find(e => e.role === 'Manager');
    const assignedTo = manager?.email || manager?.name;

    // Ollis Satz zur Lage — nur echte Daten, Name aus dem Personalstamm.
    // `to` ist das Ziel beim Antippen: Aufgaben → /Todos, eigene Schicht → /MyShifts,
    // ohne Ziel öffnet der Tipp den Olli-Chat.
    const olliLine = useMemo(() => {
        const nick = (currentEmployee?.short_name || currentEmployee?.name || user?.full_name || '')
            .trim().split(/\s+/)[0];
        const hi = nick ? `Servus ${nick}` : 'Servus';
        if (myShift?.end_time) return { text: `${hi}, deine Schicht läuft bis ${myShift.end_time}.`, to: '/MyShifts' };
        if (todayTodos.length > 0) {
            return {
                text: todayTodos.length === 1
                    ? 'Eine Aufgabe ist heute noch offen.'
                    : `${todayTodos.length} Aufgaben sind heute offen.`,
                to: '/Todos',
            };
        }
        if (permissions.canViewShifts && todayShifts.length === 0) return { text: 'Heute ist Ruhetag.' };
        const openCleaning = dueCleaningTasks.length - cleaningDone;
        if (permissions.canViewCleaning && openCleaning > 0) {
            return {
                text: openCleaning === 1 ? 'Eine Putzaufgabe ist noch offen.' : `${openCleaning} Putzaufgaben sind noch offen.`,
                to: '/Cleaning',
            };
        }
        return { text: `${hi}, heute ist alles im Griff.` };
    }, [currentEmployee, user, myShift, todayTodos.length, todayShifts.length, permissions.canViewShifts, permissions.canViewCleaning, dueCleaningTasks.length, cleaningDone]);

    const tiles = (isManager
        ? [
            { key: 'umsatz', label: 'Umsatz', icon: Euro, to: '/DailyAnalysis', permission: 'canViewAnalytics' },
            { key: 'personal', label: 'Personal', icon: Users, to: '/Employees', permission: 'canViewEmployees' },
            { key: 'plan', label: 'Plan', icon: Calendar, to: '/Calendar', permission: 'canViewShifts' },
        ]
        : [
            { key: 'rezepte', label: 'Rezepte', icon: BookOpen, to: '/Recipes', permission: 'canViewRecipes' },
            { key: 'stunden', label: 'Stunden', icon: Clock, to: '/TimeTracking', permission: 'canViewOwnTimeEntries' },
            { key: 'plan', label: 'Plan', icon: Calendar, to: '/Calendar', permission: 'canViewShifts' },
            { key: 'sitzung', label: 'Teamsitzung', icon: MessageSquare, to: '/TeamMeeting', permission: 'canViewTeamMeeting' },
        ]
    ).filter(t => permissions[t.permission]);

    if (permissions.isLoading || !user) {
        return (
            <div className="max-w-2xl mx-auto px-5 pt-3 pb-28 space-y-3 animate-pulse">
                <div className="h-6 w-32 rounded-md bg-surface" />
                <div className="h-3 w-44 rounded-md bg-surface" />
                <div className="h-[52px] rounded-[14px] bg-surface" />
                <div className="h-[76px] rounded-2xl bg-surface" />
                <div className="h-[52px] rounded-2xl bg-surface" />
                <div className="h-[52px] rounded-2xl bg-surface" />
            </div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto px-5 pt-2 pb-28 space-y-3">
            {/* Kopfzeile: Titel links, Olli + Hörer rechts */}
            <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="text-[20px] font-semibold leading-[1.2] tracking-tight text-foreground">Heute</h1>
                    <p className="text-[12px] text-muted-foreground mt-0.5">
                        {format(parseISO(today), 'EEEE, d. MMMM', { locale: de })}
                    </p>
                    <OlliBubble
                        text={olliLine.text}
                        onClick={() => (olliLine.to ? navigate(olliLine.to) : setOlliOpen(true))}
                    />
                    {isManager && (
                        <Link to="/Dashboard" className="ghost-link mt-1 text-[12px]">
                            <LayoutDashboard className="w-3.5 h-3.5" />
                            Manager-Ansicht
                        </Link>
                    )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <IncognitoToggle />
                    <OlliAssistant open={olliOpen} onOpenChange={setOlliOpen} />
                    <button
                        type="button"
                        onClick={() => setCallOpen(true)}
                        aria-label="Anrufen"
                        title="Anrufen"
                        className="w-10 h-10 rounded-full bg-surface border border-border flex items-center justify-center text-foreground active:scale-95 transition-transform"
                    >
                        <Phone className="w-[18px] h-[18px]" />
                    </button>
                </div>
            </div>

            {/* Stempel — volle Breite, direkt unter der Kopfzeile */}
            <StampButton currentEmployee={currentEmployee} />

            {/* Meine Schicht */}
            <ShiftCard shift={myShift} colleagues={colleagues} responsible={responsible} />

            {/* Wer ist gerade im Dienst */}
            <TeamClockRow />

            {/* Schicht tauschen — nur wenn heute eine eigene Schicht ansteht */}
            {myShift && permissions.canRequestShiftSwap && (
                <HeuteRow
                    icon={ArrowLeftRight}
                    title="Schicht tauschen"
                    subtitle="Abgeben oder mit jemandem tauschen"
                    to="/MyShifts?tausch=1"
                />
            )}

            {/* JETZT */}
            <Section label="Jetzt">
                {permissions.canRedeemVouchers && (
                    <HeuteRow icon={Ticket} title="Gutschein einlösen" to={`${createPageUrl('Vouchers')}?redeem=1`} />
                )}
                {permissions.canViewReservations && (
                    <HeuteRow
                        icon={Users}
                        title="Reservierungen heute"
                        to="/GuestHub"
                        badge={todayReservations.length || undefined}
                    />
                )}
                {permissions.canReportIncident && (
                    <HeuteRow icon={Siren} title="Vorfall melden" to={createPageUrl('Incidents')} />
                )}
                {permissions.canViewTodos && (
                    <HeuteRow
                        icon={ClipboardList}
                        title="Aufgaben vom Chef"
                        subtitle={todayTodos.length === 0
                            ? 'nichts offen für heute'
                            : `${todayTodos.length} heute fällig`}
                        to="/Todos"
                        badge={todayTodos.length || undefined}
                    />
                )}
                {permissions.canViewTodos && bossInfo && (
                    <HeuteRow
                        icon={Megaphone}
                        title="Info vom Chef"
                        subtitle={bossInfo.title}
                        to="/Todos"
                    />
                )}
                {permissions.canNoteToBoss && (
                    <HeuteRow
                        icon={PenLine}
                        title="Notiz an Chef"
                        subtitle="Kurze Nachricht ans Management"
                        onClick={() => setNoteOpen(true)}
                    />
                )}
            </Section>

            {/* AM ENDE DER SCHICHT */}
            <Section label="Am Ende der Schicht">
                {permissions.canViewRestock && (
                    <HeuteRow
                        icon={RefreshCw}
                        title="Getränke auffüllen"
                        to="/Warehouse?tab=keller&rundgang=1"
                        badge={countOpenRestockArticles(openRestock) || undefined}
                    />
                )}
                {permissions.canViewCleaning && (
                    <HeuteRow
                        icon={Sparkles}
                        title="Putzliste"
                        subtitle={`${cleaningDone}/${dueCleaningTasks.length} erledigt`}
                        to="/Cleaning"
                    />
                )}
                {permissions.canViewWastage && (
                    <HeuteRow icon={TrendingDown} title="Schwund melden" to="/Wastage" />
                )}
                {permissions.canViewInventory && (
                    <HeuteRow icon={Boxes} title="Inventur" to="/Inventory" />
                )}
                {permissions.canViewAccounting && (
                    <HeuteRow
                        icon={ReceiptText}
                        title="Tagesabschluss"
                        subtitle={yesterdayRevenue.length === 0 ? 'Gestern nicht gebucht' : 'Kasse zählen, Umsatz buchen'}
                        to="/DailyAnalysis"
                    />
                )}
            </Section>

            {/* VOM TEAM */}
            {isManager && (
                <Section label="Vom Team">
                    <HeuteRow
                        icon={Newspaper}
                        title="Notizen"
                        subtitle={news.length === 1 ? '1 Notiz vom Chef' : `${news.length} Notizen vom Chef`}
                        onClick={() => setNotesOpen(true)}
                        badge={news.length || undefined}
                    />
                    <HeuteRow
                        icon={MessageSquare}
                        title="Teamsitzung"
                        subtitle={nextMeeting
                            ? `${format(parseISO(nextMeeting.date), 'EEEE, d. MMMM', { locale: de })} · ${nextMeeting.time} Uhr`
                            : 'Keine geplant'}
                        to="/TeamMeeting"
                        badge={meetingTopics.length || undefined}
                    />
                    <HeuteRow
                        icon={TrendingDown}
                        title="Schwund der Woche"
                        subtitle={wastage.length === 1 ? '1 Meldung · 7 Tage' : `${wastage.length} Meldungen · 7 Tage`}
                        to="/Wastage"
                    />
                </Section>
            )}

            {/* NACHSCHAUEN */}
            {tiles.length > 0 && (
                <Section label="Nachschauen">
                    <HeuteTiles tiles={tiles} />
                </Section>
            )}

            {/* Notizen vom Chef — Sheet statt Seitenwechsel */}
            <TeamNotesSheet
                open={notesOpen}
                onOpenChange={setNotesOpen}
                isManager={isManager}
                currentUser={user}
            />

            <NoteToBossSheet
                open={noteOpen}
                onOpenChange={setNoteOpen}
                authorName={currentEmployee?.name || user.full_name}
                assignedTo={assignedTo}
                currentUserEmail={user.email}
            />

            {/* Anruf-Auswahl: Chef, Taxi, Notruf — Nummern aus den Kontaktdaten */}
            <CallHub open={callOpen} onClose={() => setCallOpen(false)} />
        </div>
    );
}