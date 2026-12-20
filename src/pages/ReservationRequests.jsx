import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Inbox } from 'lucide-react';
import { cn } from '@/lib/utils';
import ReservationRequestCard from '@/components/requests/ReservationRequestCard';
import ReservationRequestActionDialog from '@/components/requests/ReservationRequestActionDialog';
import GuestWhatsAppDialog from '@/components/requests/GuestWhatsAppDialog';

const FILTERS = [
    { value: 'neu', label: 'Neu' },
    { value: 'bestaetigt', label: 'Bestätigt' },
    { value: 'abgelehnt', label: 'Abgelehnt' },
];

/**
 * Reservierungsanfragen — Eingang der Gästeseite (ReservationRequest).
 * Bestätigen legt eine Reservation an, Ablehnen nur den Status.
 */
export default function ReservationRequests() {
    const queryClient = useQueryClient();
    const [filter, setFilter] = useState('neu');
    const [action, setAction] = useState(null); // { type, request }
    const [error, setError] = useState('');
    const [whatsapp, setWhatsapp] = useState(null); // { request, outcome }

    const { data: items = [], isLoading, isError } = useQuery({
        queryKey: ['reservation-requests', filter],
        queryFn: async () =>
            (await base44.entities.ReservationRequest.filter({ status: filter }, { sort: '-created_date', limit: 100 }))?.items ?? [],
        refetchInterval: 60_000,
    });

    const { data: counts = { neu: 0, bestaetigt: 0, abgelehnt: 0 } } = useQuery({
        queryKey: ['reservation-request-counts'],
        queryFn: async () => {
            const [neu, bestaetigt, abgelehnt] = await Promise.all([
                base44.entities.ReservationRequest.count({ status: 'neu' }),
                base44.entities.ReservationRequest.count({ status: 'bestaetigt' }),
                base44.entities.ReservationRequest.count({ status: 'abgelehnt' }),
            ]);
            return { neu, bestaetigt, abgelehnt };
        },
        refetchInterval: 60_000,
    });

    const decision = useMutation({
        mutationFn: async ({ request, type }) => {
            const res = await base44.functions.invoke('respondReservationRequest', {
                request_id: request.id,
                action: type,
            });
            const data = res?.data ?? {};
            if (!data.ok) throw new Error(data.error || 'Aktion fehlgeschlagen');
            return { request, type, duplicate: !!data.duplicate };
        },
        onSuccess: ({ request, type, duplicate }) => {
            queryClient.invalidateQueries({ queryKey: ['reservation-requests'] });
            queryClient.invalidateQueries({ queryKey: ['reservation-request-counts'] });
            queryClient.invalidateQueries({ queryKey: ['reservation-request-count-open'] });
            queryClient.invalidateQueries({ queryKey: ['reservations'] });
            queryClient.invalidateQueries({ queryKey: ['reservations-today'] });
            setAction(null);
            setError('');
            if (duplicate) toast.info('War bereits erledigt — keine zweite Reservierung angelegt.');
            else toast.success(type === 'confirm' ? 'Reservierung angelegt' : 'Anfrage abgelehnt');
            setWhatsapp({ request, outcome: type });
        },
        onError: (e) => {
            const message = e?.message || 'Fehler beim Speichern';
            setError(message);
            toast.error(message);
        },
    });

    const openAction = (type, request) => {
        setError('');
        setAction({ type, request });
    };

    const runAction = () => {
        if (!action) return;
        decision.mutate({ request: action.request, type: action.type });
    };

    return (
        <div className="max-w-3xl mx-auto px-4 py-4 space-y-4">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Reservierungsanfragen</h1>
                    <p className="page-subtitle">Anfragen von der Gästeseite — bestätigen oder ablehnen</p>
                </div>
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1">
                {FILTERS.map((f) => (
                    <button
                        key={f.value}
                        onClick={() => setFilter(f.value)}
                        className={cn(
                            'shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors min-h-[36px]',
                            filter === f.value
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'border-border text-muted-foreground hover:border-foreground/40',
                        )}
                    >
                        {f.label}
                        <span className={cn('ml-1.5', filter === f.value ? 'opacity-90' : 'opacity-60')}>
                            {counts[f.value] ?? 0}
                        </span>
                    </button>
                ))}
            </div>

            {isLoading && (
                <div className="space-y-2">
                    {[0, 1, 2].map((i) => <div key={i} className="h-32 rounded-2xl bg-surface animate-pulse" />)}
                </div>
            )}

            {isError && (
                <div className="rounded-2xl border border-status-danger/30 bg-status-danger/10 px-3 py-3 text-[13px] text-status-danger">
                    Anfragen konnten nicht geladen werden.
                </div>
            )}

            {!isLoading && !isError && items.length === 0 && (
                <div className="empty-state">
                    <Inbox className="empty-state-icon" />
                    <p className="text-sm">
                        {filter === 'neu' ? 'Keine neuen Anfragen.' : 'Keine Einträge in diesem Filter.'}
                    </p>
                </div>
            )}

            <div className="space-y-2">
                {items.map((request) => (
                    <ReservationRequestCard
                        key={request.id}
                        request={request}
                        busy={decision.isPending}
                        onConfirm={(r) => openAction('confirm', r)}
                        onReject={(r) => openAction('reject', r)}
                        onWhatsApp={(r, outcome) => setWhatsapp({ request: r, outcome })}
                    />
                ))}
            </div>

            <ReservationRequestActionDialog
                open={!!action}
                action={action?.type}
                request={action?.request}
                busy={decision.isPending}
                error={error}
                onCancel={() => { setAction(null); setError(''); }}
                onConfirm={runAction}
            />

            <GuestWhatsAppDialog
                open={!!whatsapp}
                kind="reservation"
                request={whatsapp?.request}
                outcome={whatsapp?.outcome}
                onClose={() => setWhatsapp(null)}
            />
        </div>
    );
}