import React from 'react';
import { Card } from '@/components/ui/card';
import { Clock } from 'lucide-react';
import { RETENTION_POLICY, formatRetentionPeriod } from '@/lib/retentionPolicy';

/**
 * Karte „Löschfristen" auf der Recht-Seite.
 * Zeigt die Fristen aus src/lib/retentionPolicy.js — ohne automatische Löschung.
 */
export default function RetentionPolicyCard() {
  return (
    <Card className="rounded-2xl bg-card border-border p-4">
      <div className="flex items-center gap-2 mb-3">
        <Clock className="w-4 h-4 text-primary" />
        <h3 className="text-[13.5px] font-medium text-foreground">Löschfristen</h3>
      </div>

      <ul className="divide-y divide-border/60">
        {RETENTION_POLICY.map((entry) => (
          <li key={entry.label} className="py-2.5 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
              <p className="text-[13.5px] font-medium text-foreground">{entry.label}</p>
              <span className="chip bg-primary/10 text-primary shrink-0">
                {formatRetentionPeriod(entry.months)}
              </span>
            </div>
            <p className="text-[12px] text-muted-foreground mt-1">{entry.legalBasis}</p>
            <p className="text-[12px] text-muted-foreground/80 mt-0.5">{entry.reason}</p>
          </li>
        ))}
      </ul>

      <p className="text-[12px] text-muted-foreground mt-3 pt-3 border-t border-border/60">
        Löschung erfolgt nach Fristablauf; gesetzliche Aufbewahrung geht vor.
      </p>
    </Card>
  );
}