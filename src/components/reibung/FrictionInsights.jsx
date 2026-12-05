import React from 'react';
import { Card, CardContent } from '@/components/ui/card';

export default function FrictionInsights({ insights = [] }) {
    return (
        <Card className="bg-card border-border">
            <CardContent className="p-4">
                <p className="card-head-title">Top 10 Reibungspunkte</p>
                <p className="card-head-meta mt-0.5">In Klartext, höchster Handlungsbedarf zuerst</p>

                {insights.length === 0 ? (
                    <p className="text-[13px] text-muted-foreground py-4">
                        Keine Auffälligkeiten im gewählten Zeitraum.
                    </p>
                ) : (
                    <ol className="space-y-2 mt-3">
                        {insights.map((text, index) => (
                            <li key={text} className="flex gap-2.5">
                                <span className="w-5 h-5 rounded-full bg-surface text-muted-foreground text-[11px] font-semibold flex items-center justify-center shrink-0 tabular-nums">
                                    {index + 1}
                                </span>
                                <span className="text-[13px] leading-snug text-foreground">{text}</span>
                            </li>
                        ))}
                    </ol>
                )}
            </CardContent>
        </Card>
    );
}