import React from 'react';
import { Card } from '@/components/ui/card';
import { UserCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DATA_MINIMIZATION_AUDIT } from '@/lib/dataMinimizationAudit';

const STATUS_STYLES = {
  geprüft: 'bg-status-ok/12 text-status-ok',
  gekürzt: 'bg-status-warn/14 text-status-warn',
};

/**
 * Karte „Datenminimierung" auf der Recht-Seite.
 * Prüfliste der Formulare — nicht gebrauchte Felder sind als optional markiert,
 * es wird nichts gelöscht.
 */
export default function DataMinimizationCard() {
  return (
    <Card className="rounded-2xl bg-card border-border p-4">
      <div className="flex items-center gap-2 mb-3">
        <UserCheck className="w-4 h-4 text-primary" />
        <h3 className="text-[13.5px] font-medium text-foreground">Datenminimierung</h3>
      </div>

      <ul className="divide-y divide-border/60">
        {DATA_MINIMIZATION_AUDIT.map((form) => (
          <li key={form.form} className="py-2.5 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[13.5px] font-medium text-foreground">{form.form}</p>
              <span className={cn('chip shrink-0', STATUS_STYLES[form.status])}>{form.status}</span>
            </div>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {form.fields.map((field) => (
                <span
                  key={field.name}
                  className={cn(
                    'chip border',
                    field.optional
                      ? 'border-status-warn/30 text-status-warn'
                      : 'border-border text-muted-foreground'
                  )}
                >
                  {field.name}
                  {field.optional && ' · optional'}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>

      <p className="text-[12px] text-muted-foreground mt-3 pt-3 border-t border-border/60">
        Nicht gebrauchte Felder sind als optional markiert — es wurden keine Datensätze verändert.
      </p>
    </Card>
  );
}