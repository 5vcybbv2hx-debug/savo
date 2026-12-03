/**
 * VoucherCashPayoutButton — "Restbetrag bar auszahlen".
 *
 * Nur sichtbar mit dem Aktionsrecht canRefundVouchers; die eigentliche
 * Auszahlung prüft zusätzlich die Backend-Function voucherCashPayout.
 */
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { usePermissions } from '@/components/auth/usePermissions';
import VoucherCashPayoutDialog from '@/components/vouchers/VoucherCashPayoutDialog';
import { Banknote } from 'lucide-react';

export default function VoucherCashPayoutButton({ voucher, className }) {
    const permissions = usePermissions();
    const [open, setOpen] = useState(false);

    if (!permissions.canRefundVouchers) return null;
    const redeemable = !!voucher
        && (voucher.status === 'offen' || voucher.status === 'teilweise_eingelöst')
        && (voucher.remaining_value ?? 0) > 0;
    if (!redeemable) return null;

    return (
        <>
            <Button type="button" variant="outline" className={className} onClick={() => setOpen(true)}>
                <Banknote className="w-4 h-4 mr-1.5" />
                Restbetrag bar auszahlen
            </Button>
            {open && (
                <VoucherCashPayoutDialog voucher={voucher} onClose={() => setOpen(false)} />
            )}
        </>
    );
}