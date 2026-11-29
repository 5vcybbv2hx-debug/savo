import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePermissions } from '@/components/auth/usePermissions';
import PermissionDenied from '@/components/auth/PermissionDenied';
import { STALE } from '@/lib/queryUtils';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Siren, Flame, AlertTriangle, Pill, HardHat, ShieldAlert, ArrowLeft, Plus } from 'lucide-react';
import { format, parseISO, subDays } from 'date-fns';
import { de } from 'date-fns/locale';
import IncidentReportSheet from '@/components/incidents/IncidentReportSheet';

const TYPE_META = {
    medizinisch:    { label: 'Medizinisch',    icon: Siren,        color: 'text-status-danger bg-status-danger/10' },
    gewalt:         { label: 'Gewalt',         icon: ShieldAlert,  color: 'text-status-danger bg-status-danger/10' },
    feuer:          { label: 'Feuer',          icon: Flame,        color: 'text-status-warn bg-status-warn/10' },
    ueberfall:      { label: 'Überfall',       icon: AlertTriangle,color: 'text-status-warn bg-status-warn/10' },
    diebstahl:      { label: 'Diebstahl',      icon: AlertTriangle,color: 'text-status-warn bg-status-warn/10' },
    drogen:         { label: 'Drogen',         icon: Pill,         color: 'text-status-warn bg-status-warn/10' },
    arbeitsunfall:  { label: 'Arbeitsunfall',  icon: HardHat,      color: 'text-status-warn bg-status-warn/10' },
};

const STATUS_BADGE = {
    aktiv:        'bg-status-danger/15 text-status-danger border-status-danger/30',
    dokumentiert: 'bg-primary/15 text-primary border-primary/30',
    abgeschlossen:'bg-status-ok/15 text-status-ok border-status-ok/30',
    archiviert:   'bg-muted text-muted-foreground border-border',
};

const FILTERS = [
    { key: 'all',         label: 'Alle' },
    { key: 'aktiv',       label: 'Aktiv' },
    { key: 'abgeschlossen', label: 'Abgeschlossen' },
    { key: 'training',   label: 'Schulung' },
];

export default function Incidents() {
    const permissions = usePermissions();
    const [filter, setFilter] = useState('all');
    const [sheetOpen, setSheetOpen] = useState(false);

    const { data: incidents = [], isLoading } = useQuery({
        queryKey: ['incidents'],
        queryFn: () => base44.entities.Incident.list('-incident_time', 200),
        staleTime: STALE.MEDIUM,
        enabled: permissions.isManager,
    });

    const { data: user } = useQuery({
        queryKey: ['user'],
        queryFn: () => base44.auth.me(),
        staleTime: STALE.MEDIUM,
    });

    // Eigene Meldungen der letzten 7 Tage — für alle, die melden dürfen
    const sevenDaysAgo = useMemo(() => subDays(new Date(), 7).toISOString(), []);
    const { data: myIncidents = [], isLoading: myLoading } = useQuery({
        queryKey: ['my-incidents', user?.id],
        queryFn: async () => {
            const list = await base44.entities.Incident.filter({ created_by_id: user.id }, '-incident_time', 50);
            return (list || []).filter(i => !i.incident_time || i.incident_time >= sevenDaysAgo);
        },
        enabled: !permissions.isManager && !!user?.id,
        staleTime: STALE.MEDIUM,
    });

    const filtered = useMemo(() => {
        if (filter === 'all') return incidents;
        if (filter === 'training') return incidents.filter(i => i.is_training);
        return incidents.filter(i => i.status === filter);
    }, [incidents, filter]);

    if (permissions.isLoading) {
        return <div className="max-w-2xl mx-auto px-4 py-6 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-16 rounded-xl animate-shimmer bg-muted" />)}
        </div>;
    }
    if (!permissions.canViewDashboard) return <PermissionDenied />;

    return (
        <div className="min-h-screen bg-background pb-24 md:pb-8">
            <div className="max-w-2xl mx-auto px-5 py-4 space-y-3">
                <div className="flex items-center gap-3">
                    <Link to="/" className="w-9 h-9 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-accent transition-all">
                        <ArrowLeft className="w-4 h-4" />
                    </Link>
                    <div className="flex-1 min-w-0">
                        <h1 className="page-title">Vorfälle</h1>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            {permissions.isManager ? `${incidents.length} insgesamt` : 'Melden & eigene Meldungen'}
                        </p>
                    </div>
                    <button
                        onClick={() => setSheetOpen(true)}
                        className="shrink-0 h-9 px-3.5 rounded-xl bg-primary text-primary-foreground text-[13.5px] font-semibold inline-flex items-center gap-1.5 shadow-sm active:scale-[0.98] transition-transform"
                    >
                        <Plus className="w-4 h-4" />
                        Vorfall melden
                    </button>
                </div>

                {permissions.isManager ? (
                <>
                {/* Filter */}
                <div className="flex gap-2 overflow-x-auto no-scrollbar">
                    {FILTERS.map(f => (
                        <button key={f.key} onClick={() => setFilter(f.key)}
                            className={cn(
                                'px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition-all',
                                filter === f.key
                                    ? 'bg-status-warn/70 border-status-warn/70 text-white'
                                    : 'border-border text-muted-foreground hover:text-foreground'
                            )}>
                            {f.label}
                        </button>
                    ))}
                </div>

                {isLoading ? (
                    <div className="space-y-2">
                        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-16 rounded-xl animate-shimmer bg-muted" />)}
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="text-center py-16 text-muted-foreground">
                        <ShieldAlert className="w-10 h-10 mx-auto mb-3 opacity-20" />
                        <p className="font-semibold text-foreground">Keine Vorfälle</p>
                        <p className="text-sm mt-1">Noch keine Vorfälle in diesem Filter.</p>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {filtered.map(inc => {
                            const meta = TYPE_META[inc.type] || TYPE_META.medizinisch;
                            const Icon = meta.icon;
                            return (
                                <Link key={inc.id} to={`/incidents/${inc.id}`}
                                    className="flex items-center gap-3 px-3.5 py-3 rounded-xl border border-border/50 bg-card hover:border-border cursor-pointer transition-all min-h-[64px]">
                                    <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center shrink-0', meta.color)}>
                                        <Icon className="w-4 h-4" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2">
                                            <p className="text-sm font-semibold text-foreground truncate">{meta.label}</p>
                                            {inc.is_training && (
                                                <span className="text-[9px] bg-status-warn/15 text-status-warn border border-status-warn/30 rounded px-1.5 py-0.5 font-bold shrink-0">TRAINING</span>
                                            )}
                                        </div>
                                        <p className="text-xs text-muted-foreground truncate mt-0.5">
                                            {inc.what || 'Keine Beschreibung'} · {inc.who || '—'}
                                        </p>
                                        <p className="text-[10px] text-muted-foreground/70 mt-0.5">
                                            {inc.incident_time ? format(parseISO(inc.incident_time), 'dd.MM.yyyy HH:mm', { locale: de }) : '—'}
                                        </p>
                                    </div>
                                    <Badge variant="outline" className={cn('text-[10px] shrink-0', STATUS_BADGE[inc.status] || STATUS_BADGE.aktiv)}>
                                        {inc.status}
                                    </Badge>
                                </Link>
                            );
                        })}
                    </div>
                )}
                </>
                ) : (
                <>
                    {/* Hinweis + Meldeknopf */}
                    <div className="rounded-2xl border border-border bg-card p-4">
                        <p className="text-[13.5px] font-medium text-foreground">Etwas passiert?</p>
                        <p className="text-[11.5px] text-muted-foreground mt-1">
                            Melde Vorfälle direkt aus der Schicht — Manager sehen die Meldung sofort.
                        </p>
                        <button
                            onClick={() => setSheetOpen(true)}
                            className="mt-3 w-full h-11 rounded-xl bg-primary text-primary-foreground text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.99] transition-transform"
                        >
                            <Plus className="w-4 h-4" />
                            Vorfall melden
                        </button>
                    </div>

                    {/* Meine Meldungen (7 Tage) */}
                    <div>
                        <h2 className="text-[13.5px] font-medium text-foreground px-1 mb-2">Meine Meldungen (7 Tage)</h2>
                        {myLoading ? (
                            <div className="space-y-2">
                                {Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-16 rounded-2xl animate-shimmer bg-muted" />)}
                            </div>
                        ) : myIncidents.length === 0 ? (
                            <div className="rounded-2xl border border-border/50 bg-card px-4 py-8 text-center">
                                <ShieldAlert className="w-8 h-8 mx-auto mb-2 opacity-20" />
                                <p className="text-[13.5px] font-medium text-foreground">Noch keine Meldung</p>
                                <p className="text-[11.5px] text-muted-foreground mt-1">Deine Meldungen der letzten 7 Tage erscheinen hier.</p>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {myIncidents.map(inc => {
                                    const meta = TYPE_META[inc.type] || TYPE_META.medizinisch;
                                    const Icon = meta.icon;
                                    return (
                                        <div key={inc.id} className="flex items-start gap-3 px-3.5 py-3 rounded-2xl border border-border/50 bg-card">
                                            <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center shrink-0', meta.color)}>
                                                <Icon className="w-4 h-4" />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <p className="text-[13.5px] font-semibold text-foreground truncate">{meta.label}</p>
                                                    <Badge variant="outline" className={cn('text-[10px] shrink-0', STATUS_BADGE[inc.status] || STATUS_BADGE.aktiv)}>
                                                        {inc.status}
                                                    </Badge>
                                                </div>
                                                <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{inc.what || 'Keine Beschreibung'}</p>
                                                <p className="text-[10px] text-muted-foreground/70 mt-1">
                                                    {inc.incident_time ? format(parseISO(inc.incident_time), 'dd.MM.yyyy HH:mm', { locale: de }) : '—'}
                                                    {inc.where ? ` · ${inc.where}` : ''}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </>
                )}

                <IncidentReportSheet open={sheetOpen} onOpenChange={setSheetOpen} />
            </div>
        </div>
    );
}