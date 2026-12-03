/**
 * VoucherPayoutHint — Hinweis im Tagesabschluss: Barauszahlungen des Tages.
 *
 * Summe aus VoucherRedemption mit redemption_type "barauszahlung" für den
 * gewählten Tag. Das Kassenbuch bleibt unverändert (read-only "auto") —
 * es wird kein CashbookEntry angelegt.
 */
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Banknote } from 'lucide-react';

const fmtEUR = (n) => (n ?? 0).toLocaleString('de-DE', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2,
});

export default function VoucherPayoutHint({ date }) {
    const { data = [] } = useQuery({
        queryKey: ['voucher-payouts', date],
        queryFn: () => base44.entities.VoucherRedemption.filter({
            redemption_date: date,
            redemption_type: 'barauszahlung',
        }),
        enabled: !!date,
        staleTime: 60 * 1000,
    });

    const payouts = Array.isArray(data) ? data : [];
    if (payouts.length === 0) return null;

    const sum = payouts.reduce((s, r) => s + (r.amount || 0), 0);

    return (
        <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-status-warn/10 border border-status-warn/30 text-xs">
            <Banknote className="w-3.5 h-3.5 text-status-warn shrink-0 mt-px" />
            <span className="text-muted-foreground">
                <strong className="text-foreground">Barauszahlungen Gutscheine:</strong>{' '}
                {payouts.length} {payouts.length === 1 ? 'Vorgang' : 'Vorgänge'} ·{' '}
                <strong className="text-foreground tabular-nums">{fmtEUR(sum)}</strong>{' '}
                — der Betrag hat die Kasse verlassen.
            </span>
        </div>
    );
}