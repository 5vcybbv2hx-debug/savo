import React from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Inbox } from 'lucide-react';

/** Erster Eintrag der Reservierungsliste: Eingang der Gästeseite. */
export default function ReservationRequestsEntry() {
    const { data: count = 0 } = useQuery({
        queryKey: ['reservation-request-count-open'],
        queryFn: () => base44.entities.ReservationRequest.count({ status: 'neu' }),
        refetchInterval: 60_000,
    });

    return (
        <Link
            to="/ReservationRequests"
            className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card px-3.5 py-3 shadow-card hover:border-primary/40 transition-colors"
        >
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <Inbox className="w-[18px] h-[18px] text-primary" />
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-[13.5px] font-medium text-foreground">Reservierungsanfragen</p>
                <p className="text-[12px] text-muted-foreground">
                    {count > 0 ? `${count} neu von der Gästeseite` : 'Keine neuen Anfragen'}
                </p>
            </div>
            {count > 0 && (
                <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-primary text-primary-foreground text-[11px] font-bold flex items-center justify-center">
                    {count}
                </span>
            )}
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
        </Link>
    );
}