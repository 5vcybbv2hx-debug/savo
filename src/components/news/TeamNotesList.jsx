/**
 * TeamNotesList — Notizen vom Chef (NewsItem) als Liste.
 * Wird im Sheet auf "Heute" und auf der Seite /TeamNotes verwendet.
 * Manager: anlegen, bearbeiten, abhaken, löschen. Alle anderen: nur lesen.
 */
import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format, addDays, addWeeks, addMonths } from 'date-fns';
import { de } from 'date-fns/locale';
import {
    Megaphone, ListTodo, Circle, CheckCircle2, Pencil, Trash2, Repeat,
    Plus, AlertCircle, Info, Newspaper,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { STALE } from '@/lib/queryUtils';

const PRIORITY_CONFIG = {
    info:     { icon: Info,        color: 'text-primary',           bg: 'bg-primary/10 border-primary/30' },
    wichtig:  { icon: AlertCircle, color: 'text-status-warn',       bg: 'bg-status-warn/10 border-status-warn/30' },
    dringend: { icon: AlertCircle, color: 'text-status-danger',     bg: 'bg-status-danger/10 border-status-danger/30' },
};

function getNextOccurrence(item, completedAt = new Date()) {
    const { recurrence_pattern, recurrence_interval } = item;
    if (!recurrence_pattern || recurrence_pattern === 'none') return null;
    const interval = recurrence_interval || 1;
    switch (recurrence_pattern) {
        case 'daily':   return addDays(completedAt, interval);
        case 'weekly':  return addWeeks(completedAt, interval);
        case 'monthly': return addMonths(completedAt, interval);
        default: return null;
    }
}

function recurrenceLabel(item) {
    if (!item.recurrence_pattern || item.recurrence_pattern === 'none') return null;
    const unit = item.recurrence_pattern === 'daily' ? 'täglich'
        : item.recurrence_pattern === 'weekly' ? 'wöchentlich' : 'monatlich';
    return item.recurrence_interval > 1
        ? `alle ${item.recurrence_interval} ${unit.replace('lich', '')}`
        : unit;
}

export default function TeamNotesList({ isManager, currentUser, onEdit, onCreate }) {
    const queryClient = useQueryClient();

    const { data: items = [] } = useQuery({
        queryKey: ['team-notes'],
        queryFn: () => base44.entities.NewsItem.filter({ is_active: true }, '-created_date', 50),
        staleTime: STALE.MEDIUM,
    });

    const refresh = () => {
        queryClient.invalidateQueries({ queryKey: ['team-notes'] });
        queryClient.invalidateQueries({ queryKey: ['heute-news'] });
        queryClient.invalidateQueries({ queryKey: ['news-items'] });
    };

    const completeMutation = useMutation({
        mutationFn: async (item) => {
            const completedAt = new Date();
            const nextDate = getNextOccurrence(item, completedAt);
            const completer = currentUser?.full_name || currentUser?.email || 'Team';
            return base44.entities.NewsItem.update(item.id, {
                is_completed: true,
                completed_by_name: completer,
                completed_at: completedAt.toISOString(),
                ...(nextDate ? { show_from: nextDate.toISOString() } : {}),
            });
        },
        onSuccess: () => { refresh(); toast.success('Abgehakt ✓'); },
        onError: (err) => toast.error('Fehler: ' + (err.message || 'Speichern fehlgeschlagen')),
    });

    const deleteMutation = useMutation({
        mutationFn: (id) => base44.entities.NewsItem.update(id, { is_active: false }),
        onSuccess: () => { refresh(); toast.success('Notiz entfernt'); },
        onError: (err) => toast.error('Fehler: ' + (err.message || 'Entfernen fehlgeschlagen')),
    });

    if (items.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
                <Newspaper className="w-10 h-10 opacity-25 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Noch keine Notizen vom Chef.</p>
                {isManager && onCreate && (
                    <Button onClick={onCreate} size="sm" className="gap-1.5">
                        <Plus className="w-4 h-4" />Notiz anlegen
                    </Button>
                )}
            </div>
        );
    }

    return (
        <div className="space-y-1.5">
            {isManager && onCreate && (
                <Button onClick={onCreate} variant="outline" size="sm" className="w-full h-10 gap-1.5 mb-1">
                    <Plus className="w-4 h-4" />Notiz anlegen
                </Button>
            )}

            {items.map(item => {
                const cfg = PRIORITY_CONFIG[item.priority] || PRIORITY_CONFIG.info;
                const isTask = item.type === 'task';
                const Icon = isTask ? ListTodo : Megaphone;
                const rec = recurrenceLabel(item);
                const done = !!item.is_completed;

                return (
                    <div
                        key={item.id}
                        className={cn(
                            'rounded-lg border px-3 py-2.5',
                            done ? 'border-border bg-muted/30 opacity-70' : cfg.bg
                        )}
                    >
                        <div className="flex items-start gap-2.5">
                            {isTask && isManager && !done ? (
                                <button
                                    onClick={() => completeMutation.mutate(item)}
                                    disabled={completeMutation.isPending}
                                    title="Abhaken"
                                    className="mt-0.5 shrink-0 min-h-[28px] min-w-[28px] flex items-center justify-center disabled:opacity-50"
                                >
                                    <Circle className="w-5 h-5 text-muted-foreground hover:text-status-ok transition-colors" />
                                </button>
                            ) : done ? (
                                <CheckCircle2 className="mt-0.5 shrink-0 w-5 h-5 text-status-ok" />
                            ) : (
                                <div className={cn('mt-0.5 shrink-0 w-7 h-7 rounded-lg flex items-center justify-center', cfg.bg)}>
                                    <Icon className={cn('w-4 h-4', cfg.color)} />
                                </div>
                            )}

                            <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className={cn('text-sm font-medium', done ? 'line-through text-muted-foreground' : 'text-foreground')}>
                                        {item.title}
                                    </p>
                                    {rec && (
                                        <span className="flex items-center gap-0.5 text-[9px] font-semibold text-muted-foreground bg-muted/50 px-1 py-0.5 rounded">
                                            <Repeat className="w-2.5 h-2.5" />{rec}
                                        </span>
                                    )}
                                </div>
                                {item.body && (
                                    <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">{item.body}</p>
                                )}
                                <p className="text-[10px] text-muted-foreground/70 mt-1">
                                    {format(new Date(item.created_date), 'dd.MM.yyyy', { locale: de })}
                                    {item.created_by_name ? ` · von ${item.created_by_name}` : ''}
                                    {done ? ' · erledigt' : ''}
                                </p>
                            </div>

                            {isManager && (
                                <div className="flex items-center gap-1 shrink-0">
                                    {onEdit && (
                                        <button onClick={() => onEdit(item)} title="Bearbeiten"
                                            className="text-muted-foreground hover:text-primary p-1 min-h-[32px] min-w-[32px] flex items-center justify-center transition-colors">
                                            <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                    <button onClick={() => deleteMutation.mutate(item.id)} title="Löschen"
                                        disabled={deleteMutation.isPending}
                                        className="text-muted-foreground hover:text-destructive p-1 min-h-[32px] min-w-[32px] flex items-center justify-center transition-colors disabled:opacity-50">
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}