import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Clock, Phone, User } from 'lucide-react';

const STATUSES = ['neu', 'uebernommen', 'abgelehnt', 'in_arbeit', 'abgeholt', 'storniert'];
const STATUS_LABEL = {
    neu: 'Neu',
    uebernommen: 'Übernommen',
    abgelehnt: 'Abgelehnt',
    in_arbeit: 'In Arbeit',
    abgeholt: 'Abgeholt',
    storniert: 'Storniert',
};
const STATUS_TONE = {
    neu: 'bg-primary/10 text-primary',
    uebernommen: 'bg-status-ok/10 text-status-ok',
    abgelehnt: 'bg-status-danger/10 text-status-danger',
    in_arbeit: 'bg-status-warn/10 text-status-warn',
    abgeholt: 'bg-status-ok/10 text-status-ok',
    storniert: 'bg-muted text-muted-foreground',
};

const fmtDate = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || '');
};

export default function WusaRequestList() {
    const queryClient = useQueryClient();
    const { data: items = [], isLoading } = useQuery({
        queryKey: ['wusa-requests'],
        queryFn: async () => (await base44.entities.WusaRequest.filter({}, { sort: '-created_date', limit: 100 }))?.items ?? [],
        refetchInterval: 60_000,
    });

    const setStatus = useMutation({
        mutationFn: ({ id, status }) => base44.entities.WusaRequest.update(id, { status }),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['wusa-requests'] }),
    });

    if (isLoading) {
        return <div className="py-10 text-center text-sm text-muted-foreground">Lädt …</div>;
    }

    if (items.length === 0) {
        return <div className="empty-state"><p className="text-sm">Noch keine Bestellungen von der Gästeseite.</p></div>;
    }

    return (
        <div className="space-y-2">
            {items.map((order) => (
                <Card key={order.id} className="shadow-card">
                    <CardContent className="p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <p className="text-[13.5px] font-medium text-foreground truncate">{order.name}</p>
                                <p className="text-[12px] text-muted-foreground">
                                    {order.quantity} Portion(en) · {fmtDate(order.pickup_date)} · {order.pickup_time}
                                </p>
                            </div>
                            <Select
                                value={order.status || 'neu'}
                                onValueChange={(status) => setStatus.mutate({ id: order.id, status })}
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
                            <span className={`chip ${STATUS_TONE[order.status || 'neu']}`}>{STATUS_LABEL[order.status || 'neu']}</span>
                            {order.label_text && (
                                <span className="chip bg-surface text-muted-foreground">Etikett: {order.label_text}</span>
                            )}
                            {(order.removed_ingredients || []).length > 0 && (
                                <span className="chip bg-surface text-muted-foreground">
                                    ohne {order.removed_ingredients.join(', ')}
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-3 text-[12px] text-muted-foreground">
                            <a href={`tel:${order.phone || ''}`} className="flex items-center gap-1 text-primary">
                                <Phone className="w-3.5 h-3.5" />{order.phone}
                            </a>
                            <span className="flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" />{order.source || 'Gästeseite'}
                            </span>
                        </div>
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}