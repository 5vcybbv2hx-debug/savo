import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Clock, Phone, Users } from 'lucide-react';

const STATUSES = ['neu', 'bestaetigt', 'abgelehnt', 'erledigt'];
const STATUS_LABEL = { neu: 'Neu', bestaetigt: 'Bestätigt', abgelehnt: 'Abgelehnt', erledigt: 'Erledigt' };
const STATUS_TONE = {
    neu: 'bg-primary/10 text-primary',
    bestaetigt: 'bg-status-ok/10 text-status-ok',
    abgelehnt: 'bg-status-danger/10 text-status-danger',
    erledigt: 'bg-muted text-muted-foreground',
};

const fmtDate = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || '');
};

export default function ReservationRequestList() {
    const queryClient = useQueryClient();
    const { data: items = [], isLoading } = useQuery({
        queryKey: ['reservation-requests'],
        queryFn: async () => (await base44.entities.ReservationRequest.filter({}, { sort: '-created_date', limit: 100 }))?.items ?? [],
        refetchInterval: 60_000,
    });

    const setStatus = useMutation({
        mutationFn: ({ id, status }) => base44.entities.ReservationRequest.update(id, { status }),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reservation-requests'] }),
    });

    if (isLoading) {
        return <div className="py-10 text-center text-sm text-muted-foreground">Lädt …</div>;
    }

    if (items.length === 0) {
        return <div className="empty-state"><p className="text-sm">Noch keine Reservierungsanfragen von der Gästeseite.</p></div>;
    }

    return (
        <div className="space-y-2">
            {items.map((request) => (
                <Card key={request.id} className="shadow-card">
                    <CardContent className="p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <p className="text-[13.5px] font-medium text-foreground truncate">{request.name}</p>
                                <p className="text-[12px] text-muted-foreground">
                                    {fmtDate(request.reservation_date)} · {request.reservation_time} · {request.party_size} Person(en)
                                </p>
                            </div>
                            <Select
                                value={request.status || 'neu'}
                                onValueChange={(status) => setStatus.mutate({ id: request.id, status })}
                            >
                                <SelectTrigger className="h-8 w-[124px] text-[12px]">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {STATUSES.map((s) => (
                                        <SelectItem key={s} value={s} className="text-[13px]">{STATUS_LABEL[s]}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`chip ${STATUS_TONE[request.status || 'neu']}`}>{STATUS_LABEL[request.status || 'neu']}</span>
                            {request.seating && (
                                <span className="chip bg-surface text-muted-foreground">{request.seating}</span>
                            )}
                            {request.note && (
                                <span className="chip bg-surface text-muted-foreground">{request.note}</span>
                            )}
                        </div>

                        <div className="flex items-center gap-3 text-[12px] text-muted-foreground">
                            <a href={`tel:${request.phone || ''}`} className="flex items-center gap-1 text-primary">
                                <Phone className="w-3.5 h-3.5" />{request.phone}
                            </a>
                            <span className="flex items-center gap-1">
                                <Users className="w-3.5 h-3.5" />{request.party_size}
                            </span>
                            <span className="flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" />{request.source || 'Gästeseite'}
                            </span>
                        </div>
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}