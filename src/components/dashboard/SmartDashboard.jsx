import React, { useState, useMemo, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import UpcomingBirthdaysWidget from '@/components/dashboard/UpcomingBirthdaysWidget';
import TeamNotes from '@/components/dashboard/TeamNotes';
import ManagerDashboard from '@/components/dashboard/ManagerDashboard';
import AlarmPanel from '@/components/dashboard/AlarmPanel';
import ActiveClockPanel from '@/components/dashboard/ActiveClockPanel';
import NewsPanel from '@/components/dashboard/NewsPanel';
import WishShiftsCard from '@/components/dashboard/WishShiftsCard';
import ClothingOrderCard from '@/components/dashboard/ClothingOrderCard';
import ShiftSwapInboxCard from '@/components/shifts/ShiftSwapInboxCard';
import WhatsAppMessageGenerator from '@/components/employees/WhatsAppMessageGenerator';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { queueMutation } from '@/components/utils/offlineSync';
import {
    Clock, ArrowRight, CheckSquare, Check, Sparkles, CalendarCheck,
    Users, Calendar, LogIn, LogOut, Wrench, TrendingDown,
    ShoppingCart, FileText, Package, RefreshCw, AlertTriangle,
    ChevronRight, ChevronDown, ChevronUp, Timer, ShoppingBasket, Pause, Play, Coffee,
    Euro, Clock3, BarChart3, Ticket, QrCode, TrendingUp, Target, Gauge
} from 'lucide-react';
import { format, differenceInMinutes } from 'date-fns';
import { de } from 'date-fns/locale';
import {
    isActiveEntry, formatDuration, calcWorkMinutes
} from '@/lib/nightUtils';
import { calcTotalBreakMinutes, calcLegalBreak } from '@/lib/timeTrackingHelpers';
import { useDashboardData } from '@/hooks/useDashboardData';
import QuickActions from '@/components/dashboard/QuickActions';
import { useClockInOut } from '@/hooks/useClockInOut';
import { STALE } from '@/lib/queryUtils';
import { haptics } from '@/components/utils/haptics';

// ── Helpers ───────────────────────────────────────────────────────────────────

function getGreeting() {
    const h = new Date().getHours();
    if (h < 12) return 'Guten Morgen';
    if (h < 17) return 'Guten Tag';
    if (h < 21) return 'Guten Abend';
    return 'Nachtschicht';
}

function getOperationPhase() {
    const h = new Date().getHours();
    if (h >= 6  && h < 11) return { label: 'Vorbereitung',  color: 'text-status-warn',          bg: 'bg-status-warn/10 border-status-warn/30' };
    if (h >= 11 && h < 15) return { label: 'Mittagsbetrieb',color: 'text-status-ok',           bg: 'bg-status-ok/10 border-status-ok/30' };
    if (h >= 15 && h < 18) return { label: 'Ruhephase',     color: 'text-primary',            bg: 'bg-primary/10 border-primary/30' };
    if (h >= 18 && h < 23) return { label: 'Abendbetrieb',  color: 'text-primary',             bg: 'bg-primary/10 border-primary/30' };
    return                         { label: 'Nachtschicht',  color: 'text-muted-foreground',    bg: 'bg-secondary/50 border-border/50' };
}

// ── Stempeluhr-Karte (erste Priorität) ───────────────────────────────────────

function ClockCard({ currentEmployee }) {
    const queryClient = useQueryClient();
    const { active, clockIn, clockOut, isClockingIn, isClockingOut, elapsed, shiftSummary, setShiftSummary } = useClockInOut(currentEmployee);

    // Doppeltipp zum Stempeln (Mobile-only via onTouchEnd) — 3s Eingabesperre nach Aktion
    const lastTapRef = useRef(0);
    const lockUntilRef = useRef(0);

    if (!currentEmployee) return null;

    const isOnBreak = active?.status === 'on_break';
    const openBreak = isOnBreak ? (active.breaks || []).find(b => b && b.start && !b.end) : null;

    const handleStartBreak = async () => {
        const currentBreaks = active.breaks || [];
        await base44.entities.ClockEntry.update(active.id, {
            status: 'on_break',
            breaks: [...currentBreaks, { start: new Date().toISOString(), end: null }],
        });
        queryClient.invalidateQueries({ queryKey: ['clock-entries'] });
    };

    const handleEndBreak = async () => {
        const updatedBreaks = (active.breaks || []).filter(b => b && b.start).map((b, i, arr) =>
            i === arr.length - 1 && !b.end ? { ...b, end: new Date().toISOString() } : b
        );
        await base44.entities.ClockEntry.update(active.id, {
            status: 'clocked_in',
            breaks: updatedBreaks,
        });
        queryClient.invalidateQueries({ queryKey: ['clock-entries'] });
    };

    const handleCardDoubleTap = () => {
        const now = Date.now();
        if (now < lockUntilRef.current) return;       // Sperre aktiv
        if (isClockingIn || isClockingOut) return;     // Mutation läuft
        if (isOnBreak) return;                          // Pause → kein Stempeln per Doppeltipp
        const sinceLast = now - lastTapRef.current;
        lastTapRef.current = now;
        if (sinceLast > 0 && sinceLast < 300) {
            if (active) clockOut(active.id);
            else clockIn();
            lockUntilRef.current = now + 3000;
            lastTapRef.current = 0;
        }
    };

    const completedBreaks = (active?.breaks || []).filter(b => b && b.start && b.end);
    const totalBreakMin = calcTotalBreakMinutes(active?.breaks);

    return (
        <>
        <Card className={cn(
            'border transition-colors select-none',
            isOnBreak ? 'border-status-warn/40 bg-status-warn/5' : active ? 'border-status-ok/40 bg-status-ok/5' : 'border-border bg-card'
        )}>
            <CardContent className="p-4 space-y-3" onTouchEnd={handleCardDoubleTap}>
                <div className="flex items-center gap-4">
                    <div className="w-11 h-11 rounded-full flex items-center justify-center text-white text-sm font-bold shrink-0 shadow-sm"
                        style={{ backgroundColor: currentEmployee.color || '#64748b' }}>
                        {currentEmployee.name?.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                        {active ? (
                            <>
                                <div className="flex items-center gap-1.5">
                                    <span className={cn('w-2 h-2 rounded-full animate-pulse', isOnBreak ? 'bg-status-warn/70' : 'bg-status-ok/70')} />
                                    <p className={cn('text-sm font-semibold', isOnBreak ? 'text-status-warn' : 'text-status-ok')}>
                                        {isOnBreak ? 'Pause' : 'Eingestempelt'}
                                    </p>
                                </div>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    {isOnBreak && openBreak
                                        ? `Pause seit ${format(new Date(openBreak.start), 'HH:mm')}`
                                        : `Seit ${format(new Date(active.clock_in), 'HH:mm')}${elapsed ? ` · ${elapsed}` : ''}`}
                                </p>
                            </>
                        ) : (
                            <>
                                <p className="text-sm font-semibold text-foreground">Nicht eingestempelt</p>
                                <p className="text-xs text-muted-foreground mt-0.5">{currentEmployee.name}</p>
                            </>
                        )}
                    </div>
                    {/* Buttons — stopPropagation verhindert Doppel-Tipp auf Karten-Ebene */}
                    <div className="shrink-0" onTouchEnd={e => e.stopPropagation()}>
                    {!active ? (
                        <Button size="sm"
                            onClick={() => clockIn()}
                            disabled={isClockingIn}
                            className="h-10 px-4 bg-status-ok/70 hover:bg-status-ok/70 text-white gap-1.5">
                            <LogIn className="w-4 h-4" />Ein
                        </Button>
                    ) : isOnBreak ? (
                        <Button size="sm"
                            onClick={handleEndBreak}
                            className="h-10 px-4 bg-status-ok/70 hover:bg-status-ok/70 text-white gap-1.5">
                            <Play className="w-4 h-4" />Beenden
                        </Button>
                    ) : (
                        <div className="flex gap-2">
                            <Button size="sm" variant="outline"
                                onClick={handleStartBreak}
                                className="h-10 px-3 border-status-warn/50 text-status-warn hover:bg-status-warn/10 gap-1.5">
                                <Pause className="w-4 h-4" />Pause
                            </Button>
                            <Button size="sm"
                                onClick={() => clockOut(active.id)}
                                disabled={isClockingOut}
                                className="h-10 px-4 bg-status-danger/70 hover:bg-status-danger/70 text-white gap-1.5">
                                <LogOut className="w-4 h-4" />Aus
                            </Button>
                        </div>
                    )}
                    </div>
                </div>

                {/* Dezenter Hinweis: Doppeltipp zum Stempeln */}
                <p className="text-center text-[10px] text-muted-foreground/50 pt-1">
                    Doppeltipp auf die Karte zum Stempeln
                </p>

                {/* Pause-Verlauf */}
                {completedBreaks.length > 0 && (
                    <div className="pt-2 border-t border-border/50 flex items-center gap-2 text-xs text-muted-foreground">
                        <Coffee className="w-3 h-3 shrink-0" />
                        <span>{completedBreaks.length} Pause{completedBreaks.length > 1 ? 'n' : ''}</span>
                        <span className="text-muted-foreground/60">·</span>
                        <span className="font-medium">{totalBreakMin} Min gesamt</span>
                    </div>
                )}
            </CardContent>
        </Card>

        {/* Zahltag: Schicht-Zusammenfassung nach dem Ausstempeln — muss sichtbar sein! */}
        <Sheet open={!!shiftSummary} onOpenChange={open => { if (!open) setShiftSummary(null); }}>
            <SheetContent side="bottom" className="rounded-t-2xl pb-10 px-6 pt-6">
                {shiftSummary && (
                    <div className="space-y-5">
                        <div className="text-center space-y-1">
                            <div className="text-4xl">✅</div>
                            <h2 className="text-xl font-bold text-foreground">Schicht beendet</h2>
                            <p className="text-sm text-muted-foreground">{shiftSummary.clockIn} – {shiftSummary.clockOut} Uhr</p>
                        </div>
                        <Separator />
                        <div className="grid grid-cols-2 gap-3">
                            <div className="bg-surface rounded-xl p-4 text-center space-y-1">
                                <Clock3 className="w-5 h-5 mx-auto text-muted-foreground" />
                                <p className="text-[20px] font-semibold text-foreground">{shiftSummary.paidHours}h</p>
                                <p className="text-[11px] text-muted-foreground leading-tight">Gearbeitet (inkl. {shiftSummary.breakMinutes} Min Pause)</p>
                            </div>
                            <div className="bg-surface rounded-xl p-4 text-center space-y-1">
                                <Coffee className="w-5 h-5 mx-auto text-muted-foreground" />
                                <p className="text-[20px] font-semibold text-foreground">{shiftSummary.breakMinutes} Min</p>
                                <p className="text-xs text-muted-foreground">Pause (max. 45 Min mitbezahlt)</p>
                            </div>
                            {shiftSummary.earned && (
                                <div className="bg-surface rounded-xl p-4 text-center space-y-1 col-span-2">
                                    <Euro className="w-5 h-5 mx-auto text-primary" />
                                    <p className="text-[20px] font-semibold text-primary">{shiftSummary.earned} €</p>
                                    <p className="text-xs text-muted-foreground">{shiftSummary.paidHours} × {shiftSummary.hourlyRate} €/h (Pause bis 45 Min mitbezahlt)</p>
                                </div>
                            )}
                        </div>
                        {shiftSummary.breakDetails?.length > 0 && (
                            <div className="bg-muted/50 rounded-xl p-3 space-y-1.5">
                                <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                                    <Coffee className="w-3 h-3" />
                                    Pausen im Detail:
                                </p>
                                {shiftSummary.breakDetails.map((b, i) => (
                                    <div key={i} className="flex justify-between text-xs text-muted-foreground">
                                        <span>{b.start} – {b.end || 'laufend'} Uhr</span>
                                        <span className="font-medium">{b.minutes} Min</span>
                                    </div>
                                ))}
                            </div>
                        )}
                        <Button className="w-full" onClick={() => setShiftSummary(null)}>Schließen</Button>
                    </div>
                )}
            </SheetContent>
        </Sheet>
        </>
    );
}

// ── Section Header ────────────────────────────────────────────────────────────

function SectionHeader({ label, to, linkLabel = 'Alle' }) {
    return (
        <div className="flex items-center justify-between mb-1.5">
            <p className="text-[13.5px] font-medium text-foreground tracking-tight">{label}</p>
            {to && (
                <Link to={createPageUrl(to)} className="flex items-center gap-0.5 text-xs font-medium text-muted-foreground hover:text-foreground">
                    {linkLabel} <ChevronRight className="w-3 h-3" />
                </Link>
            )}
        </div>
    );
}

// ── Kompakte Einzeiler-Sektion ────────────────────────────────────────────────
// Verdichtete Navigationszeile: Icon + Label + Anzahl + "Alle"-Link.
// Ersetzt fette Karten-Sektionen (Waren & Lager, Events, Reservierungen, Team).
function CompactRow({ to, icon: Icon, label, count, countLabel }) {
    return (
        <Link to={createPageUrl(to)} className="card-pressable">
            <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-border/50 bg-card hover:bg-accent/40 transition-colors">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-primary" />
                </div>
                <span className="text-sm font-medium text-foreground flex-1 truncate">{label}</span>
                {count != null && count > 0 && (
                    <Badge variant="outline" className="text-[10px] font-semibold bg-muted text-muted-foreground border-border/50 shrink-0">
                        {count} {countLabel}
                    </Badge>
                )}
                <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            </div>
        </Link>
    );
}

// ── Tab: HEUTE ────────────────────────────────────────────────────────────────


function TodoWidget({ todos }) {
    const queryClient = useQueryClient();
    const [completing, setCompleting] = React.useState(new Set());

    const completeMutation = useMutation({
        mutationFn: ({ id }) => base44.entities.TodoItem.update(id, { status: 'erledigt' }),
        onMutate: async ({ id }) => {
            setCompleting(prev => new Set([...prev, id]));
            // Optimistisch aus der Liste entfernen
            await queryClient.cancelQueries({ queryKey: ['todos'] });
            const prev = queryClient.getQueryData(['todos']);
            queryClient.setQueryData(['todos'], old =>
                old?.map(t => t.id === id ? { ...t, status: 'erledigt' } : t) || old
            );
            return { prev };
        },
        onError: (_, __, ctx) => {
            if (ctx?.prev) queryClient.setQueryData(['todos'], ctx.prev);
        },
        onSettled: (_, __, { id }) => {
            setCompleting(prev => { const n = new Set(prev); n.delete(id); return n; });
            queryClient.invalidateQueries({ queryKey: ['todos'] });
        },
    });

    const visible = todos.slice(0, 3);

    return (
        <div>
            <SectionHeader label={`Meine Aufgaben`} to="Todos" />
            <div className="space-y-2">
                {visible.map(t => {
                    const done = completing.has(t.id);
                    return (
                        <Card key={t.id} className={`border-border transition-all duration-300 ${done ? 'opacity-40 scale-[0.98]' : 'bg-card hover:bg-accent/20'}`}>
                            <CardContent className="p-3 flex items-center gap-3">
                                {/* Checkbox */}
                                <button
                                    onClick={() => !done && completeMutation.mutate({ id: t.id })}
                                    disabled={done}
                                    className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all ${
                                        done
                                            ? 'bg-primary border-primary'
                                            : 'border-border hover:border-primary hover:bg-primary/10'
                                    }`}
                                    title="Als erledigt markieren"
                                >
                                    {done && <Check className="w-3 h-3 text-primary-foreground" />}
                                </button>
                                {/* Titel */}
                                <p className={`text-sm flex-1 truncate ${done ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                                    {t.title}
                                </p>
                                {/* Badge */}
                                {t.priority === 'dringend' && !done && (
                                    <Badge className="bg-destructive/15 text-destructive border-destructive/30 text-[10px] shrink-0">Dringend</Badge>
                                )}
                                {/* Zur Todo-Seite */}
                                <Link to={createPageUrl('Todos')} onClick={e => e.stopPropagation()} className="text-muted-foreground hover:text-foreground shrink-0">
                                    <ChevronRight className="w-4 h-4" />
                                </Link>
                            </CardContent>
                        </Card>
                    );
                })}
                {todos.length > 3 && (
                    <Link to={createPageUrl('Todos')} className="flex items-center justify-center gap-1 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
                        Alle ({todos.length}) anzeigen <ChevronRight className="w-3 h-3" />
                    </Link>
                )}
            </div>
        </div>
    );
}

function TodayTab({ currentUser, currentEmployee, permissions, employees, todayEvents, todayReservations, todayShifts, myTodos, isManager, lowStockCount, openOrdersCount, openQuickListCount, openRestockCount, dailyClosingDone }) {

    const myShift = todayShifts.find(s => s.employee_id === currentEmployee?.id);
    const [moreOpen, setMoreOpen] = useState(false);

    // Sammle "Rest"-Items für aufklappbaren Bereich
    const hasMore = (
        (currentEmployee && !currentEmployee.sig_employee) ||
        (permissions.canViewAnalytics) ||
        (permissions.canViewRestock && openRestockCount > 0) ||
        (permissions.canViewShopping && openOrdersCount > 0) ||
        (permissions.canViewShopping && openQuickListCount > 0) ||
        (lowStockCount > 0) ||
        (todayEvents.length > 0) ||
        (todayReservations.length > 0) ||
        (employees.some(e => { if (!e.birthday) return false; const [,m,d] = e.birthday.split('-'); const next = new Date(new Date().getFullYear(), parseInt(m)-1, parseInt(d)); if (next < new Date(new Date().setHours(0,0,0,0))) next.setFullYear(next.getFullYear()+1); return Math.round((next - new Date(new Date().setHours(0,0,0,0))) / 86400000) <= 7; }))
    );

    return (
        <div className="space-y-4">
            {/* 1. Stempeluhr-Karte */}
            {currentEmployee && <ClockCard currentEmployee={currentEmployee} />}

            {/* 1b. Schnellaktionen — die vier häufigsten Griffe in einem Tipp */}
            <QuickActions permissions={permissions} />

            <ActiveClockPanel currentEmployee={currentEmployee} employees={employees} />

            {/* 2. Meine Schicht heute */}
            {currentEmployee && (
                <div>
                    <SectionHeader label="Meine Schicht heute" to="Calendar" linkLabel="Schichtplan" />
                    {myShift ? (
                        <Card className="border-primary/20 bg-primary/5">
                            <CardContent className="p-3 flex items-center gap-3">
                                <Clock className="w-4 h-4 text-primary shrink-0" />
                                <p className="text-sm font-semibold text-foreground">
                                    {myShift.start_time} – {myShift.end_time} Uhr
                                </p>
                                {myShift.shift_type && (
                                    <Badge className="ml-auto text-[10px] bg-primary/15 text-primary border-primary/30">
                                        {myShift.shift_type}
                                    </Badge>
                                )}
                            </CardContent>
                        </Card>
                    ) : (
                        <Card className="bg-card border-border">
                            <CardContent className="p-3 text-center">
                                <p className="text-sm text-muted-foreground">Keine Schicht heute eingetragen</p>
                            </CardContent>
                        </Card>
                    )}
                </div>
            )}

            {/* 3. Gutschein einlösen — Quick-Action für alle Rollen.
                ?scan=1: die Kachel öffnet direkt den QR-Scanner in der Einlöse-Ansicht. */}
            <Link to={`${createPageUrl('Vouchers')}?scan=1`}>
                <Card className="border-primary/30 bg-primary/10 hover:bg-primary/15 transition-colors card-pressable">
                    <CardContent className="p-3 flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg flex items-center justify-center gap-0.5 shrink-0 bg-primary/20 text-primary">
                            <Ticket className="w-4 h-4" />
                            <QrCode className="w-3.5 h-3.5" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-foreground">Gutschein einlösen</p>
                            <p className="text-xs text-muted-foreground">QR scannen oder Nummer eingeben</p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    </CardContent>
                </Card>
            </Link>

            {/* 4. NewsPanel — Infos & Aufgaben vom Chef (TOP-DOWN) */}
            <NewsPanel currentUser={currentUser} currentEmployee={currentEmployee} isManager={isManager} employees={employees} />

            {/* Wunschschichten — nur für Mitarbeiter, nur bei laufendem Eingabefenster */}
            {currentEmployee && <WishShiftsCard employee={currentEmployee} />}

            {/* 4. Meine Aufgaben */}
            {myTodos.length > 0 && (
                <TodoWidget todos={myTodos} />
            )}

            {/* 5. TeamNotes — Notiz ans Management (BOTTOM-UP) */}
            <TeamNotes isManager={isManager} currentUser={currentUser} compact={false} />

            {/* 6. Team heute — kompakter Einzeiler */}
            {todayShifts.length > 0 && (
                <CompactRow to="Calendar" icon={Users} label="Team heute" count={todayShifts.length} countLabel="Schicht" />
            )}

            {/* 7. Schichtwechsel-Inbox */}
            {currentEmployee && <ShiftSwapInboxCard currentEmployee={currentEmployee} />}

            {/* 8. Mehr anzeigen — aufklappbarer Rest (standardmäßig zu) */}
            {hasMore && (
                <div className="space-y-3">
                    <button
                        onClick={() => setMoreOpen(!moreOpen)}
                        className="w-full flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors rounded-xl border border-border/50 bg-card/50"
                    >
                        {moreOpen ? (
                            <><ChevronUp className="w-3.5 h-3.5" />Weniger anzeigen</>
                        ) : (
                            <><ChevronDown className="w-3.5 h-3.5" />Mehr anzeigen</>
                        )}
                    </button>

                    {moreOpen && (
                        <div className="space-y-3 animate-fade-in">
                            {/* Unterschrift Banner */}
                            {currentEmployee && !currentEmployee.sig_employee && (
                                <Link to={createPageUrl('Employees') + `?employee=${currentEmployee.id}`}>
                                    <Card className="bg-primary/10 border-primary/30 hover:bg-primary/15 transition-colors">
                                        <CardContent className="p-3 flex items-center gap-3">
                                            <FileText className="w-4 h-4 text-primary shrink-0" />
                                            <p className="text-sm font-medium text-primary flex-1">Unterschrift erforderlich</p>
                                            <ArrowRight className="w-4 h-4 text-primary shrink-0" />
                                        </CardContent>
                                    </Card>
                                </Link>
                            )}

                            {/* Klamotten-Bestellaktion */}
                            <ClothingOrderCard currentEmployee={currentEmployee} isManager={isManager} />

                            {/* Tagesabschluss */}
                            {permissions.canViewAnalytics && (
                                <Link to={createPageUrl('DailyAnalysis')}>
                                    <Card className={cn(
                                        'border card-pressable transition-colors',
                                        dailyClosingDone
                                            ? 'bg-card border-border/50 opacity-60'
                                            : 'bg-status-warn/10 border-status-warn/40 hover:bg-status-warn/15'
                                    )}>
                                        <CardContent className="p-3 flex items-center gap-3">
                                            <div className={cn(
                                                'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
                                                dailyClosingDone ? 'bg-muted text-muted-foreground' : 'bg-status-warn/20 text-status-warn'
                                            )}>
                                                <BarChart3 className="w-4 h-4" />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-semibold text-foreground">Tagesabschluss</p>
                                                <p className="text-xs text-muted-foreground">
                                                    {dailyClosingDone ? 'Erledigt ✓' : 'Heute noch offen'}
                                                </p>
                                            </div>
                                            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                                        </CardContent>
                                    </Card>
                                </Link>
                            )}

                            {/* Auswertungen — nur für Manager */}
                            {isManager && (
                                <div>
                                    <p className="text-[12px] font-medium text-muted-foreground mb-2 px-1">Auswertungen</p>
                                    <div className="grid grid-cols-2 gap-2">
                                        {[
                                            { page: 'RevenueHistory', icon: TrendingUp, label: 'Monatsanalyse', sub: 'Umsatz, Personal & Zahlarten' },
                                            { page: 'SalesAnalysis', icon: BarChart3, label: 'Verkaufs-Analyse', sub: '7/30/90 Tage & Monat' },
                                            { page: 'StaffingAnalysis', icon: Target, label: 'Personalplanung', sub: 'Personalquote & Bedarf' },
                                            { page: 'Reibung', icon: Gauge, label: 'Reibung', sub: 'Abbrüche & Klicks' },
                                        ].map(item => (
                                            <Link key={item.page} to={createPageUrl(item.page)}>
                                                <Card className="border bg-card border-border/50 card-pressable transition-colors h-full">
                                                    <CardContent className="p-3">
                                                        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-primary/10 text-primary">
                                                            <item.icon className="w-4 h-4" />
                                                        </div>
                                                        <p className="text-sm font-semibold text-foreground mt-2 truncate">{item.label}</p>
                                                        <p className="text-xs text-muted-foreground truncate">{item.sub}</p>
                                                    </CardContent>
                                                </Card>
                                            </Link>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Waren & Lager — kompakte Einzeiler */}
                            {permissions.canViewRestock && openRestockCount > 0 && (
                                <CompactRow to="Restock" icon={RefreshCw} label="Auffüllliste" count={openRestockCount} countLabel="offen" />
                            )}
                            {permissions.canViewShopping && openOrdersCount > 0 && (
                                <CompactRow to="Shopping" icon={ShoppingCart} label="Bestellungen" count={openOrdersCount} countLabel="offen" />
                            )}
                            {permissions.canViewShopping && openQuickListCount > 0 && (
                                <CompactRow to="QuickList" icon={ShoppingBasket} label="Einkaufsliste" count={openQuickListCount} countLabel="offen" />
                            )}
                            {lowStockCount > 0 && (
                                <CompactRow to="Articles" icon={AlertTriangle} label="Niedriger Bestand" count={lowStockCount} countLabel="Artikel" />
                            )}

                            {/* Events heute */}
                            {todayEvents.length > 0 && (
                                <CompactRow to="Events" icon={Sparkles} label="Events heute" count={todayEvents.length} countLabel="Event" />
                            )}

                            {/* Reservierungen heute */}
                            {todayReservations.length > 0 && (
                                <CompactRow to="GuestHub" icon={CalendarCheck} label="Reservierungen heute" count={todayReservations.length} countLabel="Buchung" />
                            )}

                            {/* Geburtstage */}
                            {employees.some(e => { if (!e.birthday) return false; const [,m,d] = e.birthday.split('-'); const next = new Date(new Date().getFullYear(), parseInt(m)-1, parseInt(d)); if (next < new Date(new Date().setHours(0,0,0,0))) next.setFullYear(next.getFullYear()+1); return Math.round((next - new Date(new Date().setHours(0,0,0,0))) / 86400000) <= 7; }) && (
                                <UpcomingBirthdaysWidget employees={employees} />
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// ── Tab: TEAM ─────────────────────────────────────────────────────────────────

function TeamTab({ employees, todayShifts, currentUser, isManager }) {
    return (
        <div className="space-y-5">
            <div>
                <SectionHeader label={`Team heute (${todayShifts.length} Schichten)`} to="Calendar" />
                {todayShifts.length === 0 ? (
                    <Card className="p-4 text-center bg-card border-border">
                        <p className="text-sm text-muted-foreground">Keine Schichten heute</p>
                    </Card>
                ) : (
                    <div className="grid grid-cols-2 gap-2">
                        {todayShifts.map(s => {
                            const emp = employees.find(e => e.id === s.employee_id);
                            return (
                                <Card key={s.id} className="bg-card border-border">
                                    <CardContent className="p-3">
                                        <div className="flex items-center gap-2 mb-1">
                                            <div className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                                                style={{ backgroundColor: s.color || emp?.color || '#64748b' }}>
                                                {s.employee_name?.charAt(0)}
                                            </div>
                                            <p className="text-xs font-medium text-foreground truncate">{s.employee_name}</p>
                                        </div>
                                        <p className="text-[10px] text-muted-foreground">{s.start_time}–{s.end_time}</p>
                                        {s.shift_type && <p className="text-[10px] text-primary mt-0.5">{s.shift_type}</p>}
                                    </CardContent>
                                </Card>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}

// ── MAIN ──────────────────────────────────────────────────────────────────────

export default function SmartDashboard({ currentUser, currentEmployee, isManager, permissions }) {
    const [activeTab, setActiveTab] = useState('heute');
    const today = format(new Date(), 'yyyy-MM-dd');
    const phase = getOperationPhase();

    const {
        shifts, events, reservations, todos, employees, articles, shopping,
        maintenanceTasks, timeEntries, pendingTimeEntries, vacationRequests,
        todayShifts, todayEvents, todayReservations,
        openTodos, myTodos, myUpcomingShifts,
        hoursThisWeek, remainingVacationDays,
        lowStockArticles, pendingVacationRequests, urgentMaintenance,
    } = useDashboardData({ isManager, currentEmployee });

    // Waren & Lager Live-Badges
    const { data: openOrders = [] } = useQuery({
        queryKey: ['dashboard-orders'],
        queryFn: async () => {
            const [a, b] = await Promise.all([
                base44.entities.ShoppingList.filter({ status: 'offen' }),
                base44.entities.ShoppingList.filter({ status: 'bestellt' }),
            ]);
            return [...a, ...b];
        },
        staleTime: STALE.MEDIUM,
        refetchInterval: false,
        enabled: permissions.canViewShopping,
    });

    const { data: openQuickList = [] } = useQuery({
        queryKey: ['dashboard-quicklist', today],
        queryFn: () => base44.entities.QuickListItem.filter({ date: today, is_completed: false }),
        staleTime: STALE.MEDIUM,
        refetchInterval: false,
        enabled: permissions.canViewShopping,
    });

    const { data: openRestock = [] } = useQuery({
        queryKey: ['dashboard-restock', today],
        queryFn: () => base44.entities.RestockItem.filter({ date: today, is_completed: false }),
        staleTime: STALE.MEDIUM,
        refetchInterval: false,
        enabled: permissions.canViewRestock,
    });

    // Tagesabschluss-Status: DailyRevenue-Eintrag für heute vorhanden?
    const { data: todayRevenue = [] } = useQuery({
        queryKey: ['daily-revenue-today', today],
        queryFn: () => base44.entities.DailyRevenue.filter({ date: today }),
        staleTime: STALE.MEDIUM,
        refetchInterval: false,
        enabled: permissions.canViewAnalytics,
    });
    const dailyClosingDone = todayRevenue.length > 0;

    // Business calendar
    const { data: businessCalendarDays = [] } = useQuery({
        queryKey: ['business-calendar-today'],
        queryFn: () => base44.entities.BusinessCalendarDay.list('-date', 60),
        staleTime: 600000,
        refetchInterval: false,
        enabled: isManager,
    });
    const todayCalendarEntry = businessCalendarDays.find(d => d.date === today);
    const isTodayClosed = todayCalendarEntry?.is_closed === true ||
        ['geschlossen', 'geschlossen_mit_reinigung', 'betriebsferien'].includes(todayCalendarEntry?.day_type);

    // Alerts für Pill-Row
    const alerts = useMemo(() => {
        const list = [];
        if (urgentMaintenance.length > 0)
            list.push({ icon: Wrench, label: `${urgentMaintenance.length} Wartung überfällig`, to: 'Maintenance', color: 'text-status-danger/25', bg: 'bg-status-danger/10 border-status-danger/30' });
        if (lowStockArticles.length > 0)
            list.push({ icon: TrendingDown, label: `${lowStockArticles.length} Artikel niedrig`, to: 'Articles', color: 'text-status-warn', bg: 'bg-status-warn/10 border-status-warn/30' });
        if (pendingVacationRequests.length > 0)
            list.push({ icon: Calendar, label: `${pendingVacationRequests.length} Urlaubsantrag${pendingVacationRequests.length > 1 ? 'e' : ''}`, to: 'MyArea?tab=urlaub', color: 'text-primary', bg: 'bg-primary/10 border-primary/30' });
        return list;
    }, [urgentMaintenance, lowStockArticles, pendingVacationRequests]);

    const tabs = [
        { id: 'heute',   label: 'Heute' },
        { id: 'team',    label: 'Team' },
        ...(isManager ? [{ id: 'manager', label: 'Manager', badge: pendingTimeEntries.length }] : []),
    ];

    const lowStockCount    = lowStockArticles.length;
    const openOrdersCount  = openOrders.length;
    const openQuickCount   = openQuickList.length;
    const openRestockCount = openRestock.length;

    return (
        <div className="min-h-screen bg-background pb-28 md:pb-8">
            <div className="max-w-2xl mx-auto px-5 py-4 sm:py-6 space-y-3">

                {/* ── Header ─────────────────────────────────────────────── */}
                <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h1 className="page-title">
                                {getGreeting()}{currentEmployee ? `, ${currentEmployee.name.split(' ')[0]}` : ''}!
                            </h1>
                            <p className="page-subtitle">
                                {format(new Date(), "EEEE, d. MMMM", { locale: de })}
                            </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            {isManager && <WhatsAppMessageGenerator employees={employees} />}
                            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                <span className="w-1.5 h-1.5 rounded-full bg-status-ok" />
                                {phase.label}
                            </div>
                        </div>
                    </div>

                    {/* Alert Pills */}
                    {isManager && (alerts.length > 0 || todayEvents.length > 0) && (
                        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                            {todayEvents.length > 0 && (
                                <Link to={createPageUrl('Events')}>
                                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium whitespace-nowrap bg-primary/10 border-primary/30 text-primary">
                                        <Sparkles className="w-3 h-3" />
                                        {todayEvents.length} Event{todayEvents.length > 1 ? 's' : ''} heute
                                    </div>
                                </Link>
                            )}
                            {alerts.map((a, i) => (
                                <Link key={i} to={createPageUrl(a.to)}>
                                    <div className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium whitespace-nowrap', a.bg, a.color)}>
                                        <a.icon className="w-3 h-3" />{a.label}
                                    </div>
                                </Link>
                            ))}
                        </div>
                    )}

                    {/* Personal Stats — nur wenn Employee verknüpft */}
                    {currentEmployee && (
                        <Card className="p-4">
                            <div className="grid grid-cols-3 gap-2">
                                {[
                                    { label: 'Std. diese Woche',  value: `${hoursThisWeek.toFixed(1)}h` },
                                    { label: 'Urlaubstage übrig', value: remainingVacationDays },
                                    { label: 'Schichten kommend', value: myUpcomingShifts.length },
                                ].map(s => (
                                    <div key={s.label} className="rounded-xl bg-surface px-3 py-3 text-center">
                                        <p className="stat-value">{s.value}</p>
                                        <p className="stat-label mt-1.5">{s.label}</p>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    )}
                </div>

                {/* ── Tabs ───────────────────────────────────────────────── */}
                <div className="flex gap-1 p-1 bg-card border border-border rounded-xl sticky top-[calc(4rem+env(safe-area-inset-top))] md:top-2 z-10">
                    {tabs.map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={cn(
                                'flex-1 py-2.5 px-2 rounded-lg text-sm font-semibold transition-all relative',
                                activeTab === tab.id
                                    ? 'bg-surface text-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                            )}
                        >
                            {tab.label}
                            {tab.badge > 0 && (
                                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] flex items-center justify-center rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold px-1">
                                    {tab.badge}
                                </span>
                            )}
                        </button>
                    ))}
                </div>

                {/* ── Tab Content ────────────────────────────────────────── */}
                {activeTab === 'heute' && (
                    <TodayTab
                        currentUser={currentUser}
                        currentEmployee={currentEmployee}
                        permissions={permissions}
                        employees={employees}
                        todayEvents={todayEvents}
                        todayReservations={todayReservations}
                        todayShifts={todayShifts}
                        myTodos={myTodos}
                        isManager={isManager}
                        lowStockCount={lowStockCount}
                        openOrdersCount={openOrdersCount}
                        openQuickListCount={openQuickCount}
                        openRestockCount={openRestockCount}
                        dailyClosingDone={dailyClosingDone}
                    />
                )}

                {activeTab === 'team' && (
                    <TeamTab
                        employees={employees}
                        todayShifts={todayShifts}
                        currentUser={currentUser}
                        isManager={isManager}
                    />
                )}

                {activeTab === 'manager' && isManager && (
                    <ManagerDashboard
                        onSwitchToEmployee={() => setActiveTab('heute')}
                        currentEmployee={currentEmployee}
                        clockEntry={null}
                        hoursThisWeek={hoursThisWeek}
                        remainingVacationDays={remainingVacationDays}
                        myUpcomingShifts={myUpcomingShifts}
                        currentUser={currentUser}
                        isManager={isManager}
                        employees={employees}
                        shifts={shifts}
                        events={events}
                        reservations={reservations}
                        todos={todos}
                        timeEntries={timeEntries}
                        vacationRequests={vacationRequests}
                        maintenanceTasks={maintenanceTasks}
                        shoppingList={shopping}
                        articles={articles}
                        cleaningTasks={[]}
                        pendingTimeEntries={pendingTimeEntries}
                        todayShifts={todayShifts}
                        todayEvents={todayEvents}
                        isTodayClosed={isTodayClosed}
                        todayCalendarEntry={todayCalendarEntry}
                        alerts={alerts}
                    />
                )}
            </div>
        </div>
    );
}