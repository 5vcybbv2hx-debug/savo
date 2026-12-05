import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import FlowCard from '@/components/reibung/FlowCard';
import FrictionInsights from '@/components/reibung/FrictionInsights';
import { computeFlowStats, buildInsights } from '@/lib/frictionStats';

const PERIODS = [7, 30];

/**
 * Reibung — Auswertung des Reibungs-Logs (nur Manager).
 * Zeigt je Ablauf Abschlussquote, Median-Dauer, Klicks und Abbrüche.
 * Kein Personenbezug, keine Einzelereignisse.
 */
export default function Reibung() {
    const [days, setDays] = useState(7);

    const { data, isLoading } = useQuery({
        queryKey: ['friction-report', days],
        queryFn: async () => {
            const res = await base44.functions.invoke('frictionReport', { days });
            return res?.data || { events: [] };
        },
        staleTime: 60000,
    });

    const events = data?.events || [];
    const stats = useMemo(() => computeFlowStats(events), [events]);
    const insights = useMemo(() => buildInsights(stats), [stats]);
    const kpi = useMemo(() => {
        const total = events.length;
        const done = events.filter((e) => e.outcome === 'done').length;
        return {
            total,
            done,
            abandoned: events.filter((e) => e.outcome === 'abandoned').length,
            errors: events.filter((e) => e.outcome === 'error').length,
            rate: total ? Math.round((done / total) * 100) : 0,
        };
    }, [events]);

    return (
        <div className="max-w-5xl mx-auto px-4 pb-10">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Reibung</h1>
                    <p className="page-subtitle">Abbrüche, Fehler und lange Abläufe — ohne Personenbezug.</p>
                </div>
                <div className="flex gap-1 rounded-xl bg-surface p-1 shrink-0">
                    {PERIODS.map((period) => (
                        <button
                            key={period}
                            onClick={() => setDays(period)}
                            className={cn(
                                'h-8 px-3 rounded-lg text-[12.5px] font-medium transition-colors',
                                days === period ? 'bg-card text-foreground shadow-card' : 'text-muted-foreground'
                            )}
                        >
                            {period} Tage
                        </button>
                    ))}
                </div>
            </div>

            <Card className="bg-card border-border mb-3">
                <CardContent className="p-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="stat-block">
                            <p className="stat-value">{kpi.total}</p>
                            <p className="stat-label mt-1">Abläufe</p>
                        </div>
                        <div className="stat-block">
                            <p className="stat-value">{kpi.rate} %</p>
                            <p className="stat-label mt-1">Abschlussquote</p>
                        </div>
                        <div className="stat-block">
                            <p className="stat-value">{kpi.abandoned}</p>
                            <p className="stat-label mt-1">Abbrüche</p>
                        </div>
                        <div className="stat-block">
                            <p className="stat-value">{kpi.errors}</p>
                            <p className="stat-label mt-1">Fehler</p>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {isLoading ? (
                <div className="space-y-3">
                    {[0, 1, 2].map((index) => (
                        <div key={index} className="h-28 rounded-2xl bg-surface animate-pulse" />
                    ))}
                </div>
            ) : stats.length === 0 ? (
                <Card className="bg-card border-border">
                    <CardContent className="p-6 text-center text-[13px] text-muted-foreground">
                        Noch keine Ereignisse im gewählten Zeitraum.
                    </CardContent>
                </Card>
            ) : (
                <>
                    <div className="space-y-3">
                        {stats.map((stat) => (
                            <FlowCard key={stat.flow} stat={stat} />
                        ))}
                    </div>
                    <div className="mt-3">
                        <FrictionInsights insights={insights} />
                    </div>
                </>
            )}
        </div>
    );
}