import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Phone, Clock, Check, X, Tag, User } from 'lucide-react';

const fmtDate = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || '');
};

/** Eine offene Bestellung aus der Gästeseite mit Übernehmen / Ablehnen. */
export default function NewWusaRequestCard({ request, busy, onAccept, onReject }) {
    const removed = Array.isArray(request.removed_ingredients) ? request.removed_ingredients : [];

    return (
        <Card className="border-primary/30 bg-primary/5">
            <CardContent className="p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-foreground flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <span className="truncate">{request.name}</span>
                        </p>
                        <p className="text-[12px] text-muted-foreground mt-0.5">
                            {request.quantity} Portion(en) · {fmtDate(request.pickup_date)} · {request.pickup_time}
                        </p>
                    </div>
                    <a
                        href={`tel:${request.phone || ''}`}
                        className="flex items-center gap-1 text-[12px] text-primary shrink-0"
                    >
                        <Phone className="w-3.5 h-3.5" />{request.phone}
                    </a>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    {request.label_text && (
                        <span className="chip bg-surface text-muted-foreground">
                            <Tag className="w-3 h-3" />{request.label_text}
                        </span>
                    )}
                    {removed.length > 0 && (
                        <span className="chip bg-status-warn/10 text-status-warn">ohne {removed.join(', ')}</span>
                    )}
                    <span className="chip bg-surface text-muted-foreground">
                        <Clock className="w-3 h-3" />{request.source || 'Gästeseite'}
                    </span>
                </div>

                <div className="flex gap-2 pt-1">
                    <Button
                        onClick={onAccept}
                        disabled={busy}
                        className="flex-1 h-9 rounded-xl gap-1.5 text-[13px]"
                    >
                        <Check className="w-4 h-4" />Übernehmen
                    </Button>
                    <Button
                        onClick={onReject}
                        disabled={busy}
                        variant="outline"
                        className="h-9 rounded-xl gap-1.5 text-[13px] text-status-danger border-status-danger/40"
                    >
                        <X className="w-4 h-4" />Ablehnen
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
}