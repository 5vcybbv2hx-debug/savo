/**
 * VoucherCashPayoutDialog — Restbetrag eines Gutscheins bar auszahlen.
 *
 * Ablauf: Betrag (max. Restwert, vorbelegt mit Restwert) + Referenz/Notiz
 * (Pflicht) → Bestätigung in Klartext → serverseitige Auszahlung
 * (voucherCashPayout prüft canRefundVouchers) → Auszahlungsbeleg zum Drucken.
 */
import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Banknote, Loader2, AlertTriangle, Printer, X } from 'lucide-react';

const fmtEUR = (n) => (n ?? 0).toLocaleString('de-DE', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2,
});

const SLIP_CSS = `
.slip-bebas { font-family: 'Bebas Neue', 'Century Gothic', 'Jost', sans-serif; }
@media print {
  @page { size: 80mm auto; margin: 0; }
  body * { visibility: hidden !important; }
  #voucher-payout-slip, #voucher-payout-slip * { visibility: visible !important; }
  #voucher-payout-overlay { position: static !important; background: transparent !important; overflow: visible !important; }
  #voucher-payout-slip {
    position: absolute !important; left: 0 !important; top: 0 !important;
    width: 80mm !important; max-width: 80mm !important; margin: 0 !important;
    padding: 0 3mm 4mm !important; border: 0 !important; border-radius: 0 !important;
    box-shadow: none !important; background: #ffffff !important;
  }
  .slip-noprint { display: none !important; }
}
`;

export default function VoucherCashPayoutDialog({ voucher, onClose }) {
    const queryClient = useQueryClient();
    const remaining = voucher?.remaining_value ?? 0;
    const [amount, setAmount] = useState(String(remaining));
    const [reference, setReference] = useState('');
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState(null);
    const [slip, setSlip] = useState(null);

    const amt = Math.round((parseFloat(amount) || 0) * 100) / 100;
    const amountValid = amt > 0 && amt <= remaining;
    const referenceValid = reference.trim().length >= 2;
    const valid = amountValid && referenceValid;

    const execute = async () => {
        if (!valid || pending) return;
        setPending(true);
        setError(null);
        try {
            const res = await base44.functions.invoke('voucherCashPayout', {
                voucher_id: voucher.id,
                amount: amt,
                reference: reference.trim(),
            });
            const data = res?.data || {};
            if (data.error) throw new Error(data.error);
            queryClient.invalidateQueries({ queryKey: ['vouchers'] });
            queryClient.invalidateQueries({ queryKey: ['voucher-redemptions'] });
            setConfirmOpen(false);
            setSlip({
                amount: data.redemption?.amount ?? amt,
                at: new Date(),
                by: data.redemption?.paid_out_by_name || data.redemption?.redeemed_by_name || '',
                reference: reference.trim(),
                newRemaining: data.newRemaining ?? 0,
            });
        } catch (err) {
            setConfirmOpen(false);
            setError(err?.response?.data?.error || err?.message || String(err));
        } finally {
            setPending(false);
        }
    };

    // ── Auszahlungsbeleg (Bildschirm-Dialog mit Drucken) ───────────────────
    if (slip) {
        return (
            <div
                id="voucher-payout-overlay"
                className="fixed inset-0 z-[110] overflow-auto bg-black/70"
                onClick={onClose}
            >
                <style>{SLIP_CSS}</style>
                <div className="min-h-full flex flex-col items-center justify-center gap-4 p-4">
                    <div
                        id="voucher-payout-slip"
                        onClick={(e) => e.stopPropagation()}
                        className="w-[302px] bg-card text-foreground rounded-lg shadow-2xl px-5 py-6"
                    >
                        <p className="slip-bebas text-center text-[30px] leading-none tracking-[0.32em]">SAVO</p>
                        <div className="border-t-2 border-black mt-3 mb-3" />
                        <p className="slip-bebas text-center text-[20px] leading-none tracking-[0.16em]">
                            BAR-AUSZAHLUNG
                        </p>
                        <p className="text-center text-[38px] font-bold leading-none mt-3 tabular-nums">
                            {fmtEUR(slip.amount)}
                        </p>
                        <div className="border-t border-dashed border-black my-3.5" />
                        <div className="space-y-1.5 text-[12px]">
                            <div className="flex justify-between gap-3">
                                <span className="tracking-wide">GUTSCHEIN-NR.</span>
                                <span className="font-bold text-[15px] tabular-nums">{voucher.voucher_number}</span>
                            </div>
                            <div className="flex justify-between gap-3">
                                <span className="tracking-wide">DATUM</span>
                                <span className="font-semibold">
                                    {slip.at.toLocaleDateString('de-DE')} · {slip.at.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr
                                </span>
                            </div>
                            <div className="flex justify-between gap-3">
                                <span className="tracking-wide">MITARBEITER</span>
                                <span className="font-semibold text-right">{slip.by || '—'}</span>
                            </div>
                            <div className="flex justify-between gap-3">
                                <span className="tracking-wide">REFERENZ</span>
                                <span className="font-semibold text-right">{slip.reference}</span>
                            </div>
                            <div className="flex justify-between gap-3">
                                <span className="tracking-wide">RESTWERT</span>
                                <span className="font-semibold tabular-nums">{fmtEUR(slip.newRemaining)}</span>
                            </div>
                        </div>
                        <div className="border-t border-dashed border-black mt-4 pt-6">
                            <div className="border-b border-black h-6" />
                            <p className="text-[10px] tracking-wide mt-1">Unterschrift Gast / Empfänger</p>
                        </div>
                        <div className="mt-4 pt-4">
                            <div className="border-b border-black h-6" />
                            <p className="text-[10px] tracking-wide mt-1">Unterschrift Mitarbeiter</p>
                        </div>
                    </div>

                    <div className="slip-noprint flex items-center gap-2">
                        <Button variant="secondary" onClick={onClose}>
                            <X className="w-4 h-4 mr-1.5" />
                            Schließen
                        </Button>
                        <Button onClick={() => window.print()}>
                            <Printer className="w-4 h-4 mr-1.5" />
                            Drucken
                        </Button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <>
            <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
                <DialogContent className="max-w-sm">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Banknote className="w-4 h-4 text-primary" />
                            Restbetrag bar auszahlen
                        </DialogTitle>
                    </DialogHeader>

                    <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs text-muted-foreground bg-muted/40 rounded-lg px-3 py-2">
                            <span>Gutschein Nr. {voucher.voucher_number} · Restwert</span>
                            <span className="font-bold text-foreground text-sm tabular-nums">{fmtEUR(remaining)}</span>
                        </div>

                        <label className="space-y-1 block">
                            <span className="text-[11px] font-medium text-muted-foreground">Betrag (€) *</span>
                            <Input type="number" step="0.01" min="0.01" max={remaining}
                                inputMode="decimal" value={amount} autoFocus
                                onChange={(e) => setAmount(e.target.value)} />
                            <span className="text-[11px] text-muted-foreground block">
                                Maximal der Restwert. Standard ist der ganze Restbetrag.
                            </span>
                            {amount !== '' && !amountValid && (
                                <span className="text-[11px] text-destructive">
                                    Betrag muss zwischen 0 und {fmtEUR(remaining)} liegen.
                                </span>
                            )}
                        </label>

                        <label className="space-y-1 block">
                            <span className="text-[11px] font-medium text-muted-foreground">Referenz / Notiz *</span>
                            <Input type="text" placeholder="z. B. Name des Gastes"
                                value={reference}
                                onChange={(e) => setReference(e.target.value)} />
                            {reference !== '' && !referenceValid && (
                                <span className="text-[11px] text-destructive block">
                                    Bitte mindestens 2 Zeichen — z. B. Name des Gastes.
                                </span>
                            )}
                        </label>

                        {error && (
                            <p className="text-xs text-destructive flex items-center gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5" />{error}
                            </p>
                        )}

                        <DialogFooter className="flex gap-2">
                            <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>
                                Abbrechen
                            </Button>
                            <Button type="button" disabled={!valid || pending} onClick={() => setConfirmOpen(true)}>
                                Auszahlen
                            </Button>
                        </DialogFooter>
                    </div>
                </DialogContent>
            </Dialog>

            <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <AlertDialogContent className="max-w-sm">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Bar auszahlen bestätigen</AlertDialogTitle>
                        <AlertDialogDescription>
                            {fmtEUR(amt)} bar auszahlen. Der Betrag verlässt die Kasse.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={pending}>Abbrechen</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={pending}
                            onClick={(e) => { e.preventDefault(); execute(); }}
                        >
                            {pending && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                            Ja, auszahlen
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}