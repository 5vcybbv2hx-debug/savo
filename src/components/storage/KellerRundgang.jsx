import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { loadRestockItemsForToday } from '@/lib/restockCarryover';
import { STALE } from '@/lib/queryUtils';
import RundgangMode from '@/components/restock/RundgangMode';
import { cn } from '@/lib/utils';

/**
 * Rundgang im Keller-Tab: eigenständige Datenanbindung für RundgangMode.
 * Der Rundgang selbst ist tagesbasiert (RundgangSession) — alle Mitarbeiter
 * arbeiten am selben Fach-Stand, unabhängig davon, wer ihn gestartet hat.
 */
export default function KellerRundgang() {
    const queryClient = useQueryClient();
    const [toast, setToast] = useState(null);

    const showToast = (message, type = 'error') => {
        setToast({ message, type });
        setTimeout(() => setToast(null), 4000);
    };

    const { data: restockItems = [] } = useQuery({
        queryKey: ['restock-items'],
        queryFn: () => loadRestockItemsForToday(200),
        staleTime: STALE.MEDIUM,
    });

    const { data: articles = [] } = useQuery({
        queryKey: ['articles'],
        queryFn: () => base44.entities.Article.list('name', 500),
        staleTime: STALE.SLOW,
    });

    const invalidate = () => {
        queryClient.invalidateQueries({ queryKey: ['restock-items'] });
        queryClient.invalidateQueries({ queryKey: ['restock-open'] });
    };

    const createMutation = useMutation({
        mutationFn: (data) => base44.entities.RestockItem.create(data),
        onSuccess: invalidate,
        onError: () => showToast('Fehler beim Erstellen des Eintrags'),
    });

    const updateMutation = useMutation({
        mutationFn: ({ id, data }) => base44.entities.RestockItem.update(id, data),
        onSuccess: invalidate,
        onError: () => showToast('Fehler beim Aktualisieren'),
    });

    return (
        <div className="space-y-3">
            {toast && (
                <div className={cn(
                    'px-3 py-2 rounded-xl text-xs font-medium border',
                    toast.type === 'success'
                        ? 'bg-status-ok/10 border-status-ok/30 text-status-ok'
                        : toast.type === 'info'
                            ? 'bg-primary/10 border-primary/30 text-primary'
                            : 'bg-destructive/10 border-destructive/30 text-destructive'
                )}>
                    {toast.message}
                </div>
            )}
            <RundgangMode
                restockItems={restockItems}
                articles={articles}
                createMutation={createMutation}
                updateMutation={updateMutation}
                showToast={showToast}
            />
        </div>
    );
}