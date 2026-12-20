import React from 'react';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { usePermissions } from '@/components/auth/usePermissions';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { STALE } from '@/lib/queryUtils';
import { useZuverdienstAccess } from '@/hooks/useZuverdienstAccess';
import { cn } from '@/lib/utils';
import { MapPin, CheckSquare, Brush, Star, Utensils, Truck, Wrench, Siren, Ticket, CalendarPlus, Coins, Inbox } from 'lucide-react';
import { format } from 'date-fns';

function StatBadge({ count, variant = 'default' }) {
    if (!count) return null;
    return (
        <span className={cn(
            'ml-auto text-xs font-bold px-2 py-0.5 rounded-full',
            variant === 'warning' ? 'bg-status-warn/20 text-status-warn' :
            variant === 'danger'  ? 'bg-destructive/20 text-destructive' :
                                    'bg-primary/20 text-primary'
        )}>
            {count}
        </span>
    );
}

function NavCard({ icon: Icon, label, description, page, badge, badgeVariant, permission }) {
    const navigate = useNavigate();
    const permissions = usePermissions();
    if (permission && !permissions[permission]) return null;
    return (
        <button
            onClick={() => navigate(createPageUrl(page))}
            className="flex items-center gap-4 w-full p-4 rounded-xl border text-left transition-all active:scale-[0.98] bg-card border-border/50 hover:border-border hover:bg-accent/20 cursor-pointer"
        >
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground">{label}</p>
                {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
            </div>
            {badge !== undefined && <StatBadge count={badge} variant={badgeVariant} />}
        </button>
    );
}

export default function BetriebHub() {
    const permissions = usePermissions();
    const { hasAccess: hasZuverdienstAccess } = useZuverdienstAccess();
    const today = format(new Date(), 'yyyy-MM-dd');

    const { data: todos = [] } = useQuery({
        queryKey: ['todos-open-today'],
        queryFn: () => base44.entities.TodoItem.filter({ is_archived: false }, '-created_date', 100),
        staleTime: STALE.MEDIUM,
        enabled: permissions.canViewTodos,
    });

    const { data: reservations = [] } = useQuery({
        queryKey: ['reservations-today'],
        queryFn: () => base44.entities.Reservation.filter({ date: today }, 'time', 100),
        staleTime: STALE.MEDIUM,
    });

    // Offene Putzaufgaben (is_active && nicht erledigt) — Badge auf Putzliste-Karte
    const { data: cleaningTasks = [] } = useQuery({
        queryKey: ['cleaning-tasks-open'],
        queryFn: () => base44.entities.CleaningTask.filter({ is_active: true }, 'area', 200),
        staleTime: STALE.MEDIUM,
        enabled: permissions.canViewCleaning,
    });
    const openCleaningCount = cleaningTasks.filter(t => !t.is_completed).length;

    return (
        <div className="max-w-2xl mx-auto px-5 py-4 pb-32 md:pb-8">
            <div className="mb-6">
                <h1 className="page-title">Betrieb</h1>
                <p className="page-subtitle">Gäste, Aufgaben & tägliche Abläufe</p>
            </div>

            {/* Gäste */}
            <div className="mb-6">
                <p className="text-[13.5px] font-medium text-foreground tracking-tight mb-3 px-1">Gäste</p>
                <div className="space-y-2">
                    <NavCard icon={Inbox} label="Reservierungsanfragen"
                        description="Anfragen der Gästeseite bestätigen oder ablehnen"
                        page="ReservationRequests" permission="isManager" />
                    <NavCard icon={CalendarPlus} label="Reservierung"
                        description="Tisch reservieren, Gast erfassen"
                        page="GuestHub?neu=1" permission="canEditReservations" />
                    <NavCard icon={MapPin} label="Gäste & Tische"
                        description={reservations.length > 0 ? `${reservations.length} Reservierungen heute` : 'Tische & Reservierungen'}
                        page="GuestHub" permission="canViewReservations" />
                    <NavCard icon={Ticket} label="Gutscheine"
                        description="Ausgeben, einlösen, Bestand"
                        page="Vouchers" permission="canViewDashboard" />
                </div>
            </div>

            {/* Aufgaben */}
            <div className="mb-6">
                <p className="text-[13.5px] font-medium text-foreground tracking-tight mb-3 px-1">Aufgaben</p>
                <div className="space-y-2">
                    <NavCard icon={CheckSquare} label="Aufgaben"       description="Todos & offene Punkte"            page="Todos"       badge={todos.filter(t => t.status !== 'erledigt').length || undefined} permission="canViewTodos" />
                    <NavCard icon={Brush}       label="Putzliste"      description="Reinigungsaufgaben & Checkliste"  page="Cleaning"    badge={openCleaningCount || undefined} badgeVariant="warning" permission="canViewCleaning" />
                    {hasZuverdienstAccess && <NavCard icon={Coins} label="Zuverdienst" description="Bezahlte Aufgaben übernehmen & stempeln" page="Zuverdienst" />}
                    <NavCard icon={Wrench}      label="Wartung & Reparaturen" description="Wartungs- & Reparaturaufträge"     page="Maintenance" permission="canViewTodos" />
                    <NavCard icon={Siren}       label="Vorfälle"       description="Medizinisch, Gewalt, Diebstahl, Arbeitsunfall" page="Incidents" permission="isManager" />
                </div>
            </div>

            {/* Speisen */}
            <div className="mb-6">
                <p className="text-[13.5px] font-medium text-foreground tracking-tight mb-3 px-1">Speisen</p>
                <div className="space-y-2">
                    <NavCard icon={Utensils} label="Wurstsalat" description="Vorbestellungen · jeden Dienstag" page="Wusa" />
                </div>
            </div>

            {/* Veranstaltungen */}
            {permissions.canViewEvents && (
                <div className="mb-6">
                    <p className="text-[13.5px] font-medium text-foreground tracking-tight mb-3 px-1">Veranstaltungen</p>
                    <div className="space-y-2">
                        <NavCard icon={Star} label="Events" description="Veranstaltungen planen & verwalten" page="Events" permission="canViewEvents" />
                        <NavCard icon={Truck} label="Außeneinsätze" description="Catering & externe Einsätze" page="ExternalJobs" permission="canViewEvents" />
                    </div>
                </div>
            )}

        </div>
    );
}