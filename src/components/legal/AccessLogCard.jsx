import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck, Loader2 } from 'lucide-react';

/**
 * Zugriffsprotokoll: letzte 100 Einträge aus AccessLog, neueste zuerst.
 * Daten kommen über getAccessLog (Prüfung Admin/Manager serverseitig).
 */
const ACTION_LABELS = {
  view_document: 'Ansehen',
  upload_document: 'Hochladen',
  delete_document: 'Löschen',
  view_employee: 'Mitarbeiter',
  view_timeentry: 'Zeiteintrag',
  export_data: 'Export',
  update_employee: 'Änderung',
};

const FILTER_OPTIONS = [
  { value: 'all', label: 'Alle Aktionen' },
  { value: 'view_document', label: 'Ansehen' },
  { value: 'upload_document', label: 'Hochladen' },
  { value: 'delete_document', label: 'Löschen' },
  { value: 'export_data', label: 'Export' },
  { value: 'update_employee', label: 'Änderung' },
];

const formatStamp = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${date.toLocaleDateString('de-DE')} ${date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
};

export default function AccessLogCard() {
  const [action, setAction] = useState('all');

  const { data, isLoading } = useQuery({
    queryKey: ['access-log', action],
    queryFn: async () => {
      const response = await base44.functions.invoke('getAccessLog', {
        ...(action === 'all' ? {} : { action }),
        limit: 100,
      });
      return response?.data || { items: [], employee_names: {} };
    },
    staleTime: 60_000,
  });

  const entries = data?.items || [];
  const names = data?.employee_names || {};

  return (
    <Card className="bg-card border-border">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-[13.5px] font-medium flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-primary" />
              Zugriffsprotokoll
            </CardTitle>
            <p className="text-[11px] text-muted-foreground mt-1">
              Letzte 100 Einträge, neueste zuerst. Ansehen, Hochladen und Löschen von Personaldokumenten.
            </p>
          </div>
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger className="h-9 w-[150px] shrink-0 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FILTER_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-6">
            <Loader2 className="w-4 h-4 animate-spin" />
            Protokoll wird geladen…
          </div>
        ) : entries.length === 0 ? (
          <p className="text-xs text-muted-foreground py-6">
            Noch keine Einträge{action === 'all' ? '' : ' für diese Aktion'}.
          </p>
        ) : (
          <div className="space-y-1.5">
            {entries.map((entry) => {
              const person = names[entry.employee_id] || entry.employee_id;
              return (
                <div key={entry.id} className="flex items-start gap-2 p-2 rounded-xl bg-surface">
                  <span className="chip bg-primary/10 text-primary shrink-0">
                    {ACTION_LABELS[entry.action] || entry.action}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] text-foreground truncate">
                      {entry.user_email}
                      {person ? <span className="text-muted-foreground"> · {person}</span> : null}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {formatStamp(entry.timestamp)}
                      {entry.ip_address && entry.ip_address !== 'unknown' ? ` · IP ${entry.ip_address}` : ''}
                      {entry.status !== 'success' ? ` · ${entry.status === 'denied' ? 'abgelehnt' : 'Fehler'}` : ''}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}