import React from 'react';
import { Calendar, Clock, MessageCircle, Phone, Users, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDateDE } from '@/lib/reservationRequestWhatsApp';
import { cn } from '@/lib/utils';

const STATUS_LABEL = { neu: 'Neu', bestaetigt: 'Bestätigt', abgelehnt: 'Abgelehnt', erledigt: 'Erledigt' };
const STATUS_TONE = {
    neu: 'bg-primary/10 text-primary',
    bestaetigt: 'bg-status-ok/10 text-status-ok',
    abgelehnt: 'bg-status-danger/10 text-status-danger',
    erledigt: 'bg-muted text-muted-foreground',
};

export default function ReservationRequestCard({ request, busy, onConfirm, onReject, onWhatsApp }) {
    const status = request.status || 'neu';

    return (
        <div className="rounded-2xl border border-border/60 bg-card p-3.5 shadow-card space-y-2.5">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-foreground truncate">{request.name}</p>
                    <p className="text-[12px] text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{formatDateDE(request.reservation_date)}</span>
                        <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{request.reservation_time}</span>
                        <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" />{request.party_size} Person(en)</span>
                    </p>
                </div>
                <span className={cn('chip shrink-0', STATUS_TONE[status])}>{STATUS_LABEL[status]}</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
                {request.seating && <span className="chip bg-surface text-muted-foreground">{request.seating}</span>}
                <span className="chip bg-surface text-muted-foreground">{request.source || 'Gästeseite'}</span>
                {request.phone ? (
                    <a href={`tel:${request.phone}`} className="chip bg-primary/10 text-primary gap-1">
                        <Phone className="w-3 h-3" />{request.phone}
                    </a>
                ) : (
                    <span className="chip bg-status-warn/10 text-status-warn">Keine Nummer</span>
                )}
            </div>

            {request.note && (
                <p className="text-[12.5px] text-muted-foreground rounded-xl bg-surface px-3 py-2 leading-snug">
                    {request.note}
                </p>
            )}

            {status === 'neu' ? (
                <div className="flex gap-2 pt-0.5">
                    <Button
                        onClick={() => onConfirm(request)}
                        disabled={busy}
                        className="flex-1 h-10 rounded-xl gap-1.5 text-[13.5px] font-semibold"
                    >
                        <Check className="w-4 h-4" />Bestätigen
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() => onReject(request)}
                        disabled={busy}
                        className="flex-1 h-10 rounded-xl gap-1.5 text-[13.5px] font-semibold border-status-danger/40 text-status-danger hover:bg-status-danger/10"
                    >
                        <X className="w-4 h-4" />Ablehnen
                    </Button>
                </div>
            ) : (
                <Button
                    variant="outline"
                    onClick={() => onWhatsApp(request, status === 'bestaetigt' ? 'confirm' : 'reject')}
                    disabled={busy}
                    className="w-full h-9 rounded-xl gap-1.5 text-[13px]"
                >
                    <MessageCircle className="w-4 h-4" />Gast per WhatsApp informieren
                </Button>
            )}
        </div>
    );
}