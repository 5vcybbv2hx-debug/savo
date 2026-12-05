import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { flowLabel, formatDuration } from '@/lib/frictionStats';

const TONES = {
    danger: 'bg-status-danger/10 text-status-danger border-status-danger/30',
    warn: 'bg-status-warn/10 text-status-warn border-status-warn/30',
    ok: 'bg-status-ok/10 text-status-ok border-status-ok/30',
};

export default function FlowCard({ stat }) {
    const percent = Math.round(stat.completionRate * 100);
    const tone = stat.abandonRate >= 0.3 ? 'danger' : stat.abandonRate >= 0.15 ? 'warn' : 'ok';

    return (
        <Card className="bg-card border-border">
            <CardContent className="p-4 space-y-3">
                <div className="card-head">
                    <div>
                        <p className="card-head-title">{flowLabel(stat.flow)}</p>
                        <p className="card-head-meta mt-0.5">{stat.total} Abläufe</p>
                    </div>
                    <span className={cn('chip border', TONES[tone])}>{percent} % abgeschlossen</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="stat-block">
                        <p className="stat-value">{percent}%</p>
                        <p className="stat-label mt-1">Abschlussquote</p>
                    </div>
                    <div className="stat-block">
                        <p className="stat-value">{formatDuration(stat.medianMs)}</p>
                        <p className="stat-label mt-1">Median-Dauer</p>
                    </div>
                    <div className="stat-block">
                        <p className="stat-value">{String(stat.avgClicks).replace('.', ',')}</p>
                        <p className="stat-label mt-1">Ø Klicks</p>
                    </div>
                    <div className="stat-block">
                        <p className="stat-value">{stat.abandoned}</p>
                        <p className="stat-label mt-1">Abbrüche</p>
                    </div>
                </div>

                {stat.errorKinds.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                        {stat.errorKinds.map((entry) => (
                            <span key={entry.kind} className="chip bg-status-danger/10 text-status-danger">
                                {entry.kind} · {entry.count}
                            </span>
                        ))}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}