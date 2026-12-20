import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Inbox } from 'lucide-react';
import NewWusaRequestCard from './NewWusaRequestCard';
import WusaRequestActionDialog from './WusaRequestActionDialog';
import GuestWhatsAppDialog from '@/components/requests/GuestWhatsAppDialog';

/**
 * Offene Wusa-Bestellungen aus der Gästeseite, oben in der Wusa-Übersicht.
 * Übernehmen legt eine WusaOrder an (external_id verhindert Doppel),
 * Ablehnen setzt nur den Status.
 */
export default function NewWusaRequests() {
    const queryClient = useQueryClient();
    const [pending, setPending] = useState(null); // { action, request }
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [whatsapp, setWhatsapp] = useState(null); // { request, outcome }

    const { data: requests = [] } = useQuery({
        queryKey: ['wusa-requests', 'neu'],
        queryFn: async () =>
            (await base44.entities.WusaRequest.filter(
                { status: 'neu' },
                { sort: 'pickup_date', limit: 50 }
            ))?.items ?? [],
        refetchInterval: 60_000,
    });

    const run = async () => {
        if (!pending || busy) return;
        setBusy(true);
        setError('');
        try {
            const res = await base44.functions.invoke('respondWusaRequest', {
                request_id: pending.request.id,
                action: pending.action,
            });
            const data = res?.data ?? {};
            if (data.ok === false) {
                setError(data.error || 'Aktion fehlgeschlagen');
                return;
            }
            toast.success(pending.action === 'accept' ? 'Bestellung übernommen' : 'Bestellung abgelehnt');
            setWhatsapp({ request: pending.request, outcome: pending.action });
            setPending(null);
            queryClient.invalidateQueries({ queryKey: ['wusa-requests'] });
            queryClient.invalidateQueries({ queryKey: ['wusa-orders'] });
        } catch (e) {
            setError(e?.response?.data?.error || e?.message || 'Aktion fehlgeschlagen');
        } finally {
            setBusy(false);
        }
    };

    // Der WhatsApp-Dialog lebt weiter, auch wenn die letzte Anfrage gerade erledigt wurde.
    if (requests.length === 0 && !whatsapp) return null;

    return (
        <div className="space-y-2">
            {requests.length > 0 && (
                <>
                    <div className="flex items-center gap-2">
                        <Inbox className="w-4 h-4 text-primary" />
                        <h2 className="text-[13.5px] font-semibold text-foreground">Neue Vorbestellungen</h2>
                        <span className="text-[11px] font-semibold text-primary bg-primary/10 px-1.5 py-0.5 rounded-full">
                            {requests.length}
                        </span>
                    </div>

                    <div className="space-y-2">
                        {requests.map((request) => (
                            <NewWusaRequestCard
                                key={request.id}
                                request={request}
                                busy={busy}
                                onAccept={() => { setError(''); setPending({ action: 'accept', request }); }}
                                onReject={() => { setError(''); setPending({ action: 'reject', request }); }}
                            />
                        ))}
                    </div>
                </>
            )}

            <WusaRequestActionDialog
                open={!!pending}
                action={pending?.action}
                request={pending?.request}
                busy={busy}
                error={error}
                onCancel={() => { if (!busy) { setPending(null); setError(''); } }}
                onConfirm={run}
            />

            <GuestWhatsAppDialog
                open={!!whatsapp}
                kind="wusa"
                request={whatsapp?.request}
                outcome={whatsapp?.outcome}
                onClose={() => setWhatsapp(null)}
            />
        </div>
    );
}