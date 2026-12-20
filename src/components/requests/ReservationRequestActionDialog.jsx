import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertCircle, Loader2 } from 'lucide-react';
import { formatDateDE } from '@/lib/reservationRequestWhatsApp';

/** Kurze Rückfrage vor Bestätigen/Ablehnen. Bleibt bei Fehlern offen und zeigt sie an. */
export default function ReservationRequestActionDialog({ open, action, request, busy, error, onCancel, onConfirm }) {
    const isConfirm = action === 'confirm';
    if (!request) return null;

    return (
        <Dialog open={open} onOpenChange={(value) => { if (!value && !busy) onCancel(); }}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>{isConfirm ? 'Anfrage bestätigen?' : 'Anfrage ablehnen?'}</DialogTitle>
                    <DialogDescription>
                        {isConfirm
                            ? `Für ${request.name} wird eine Reservierung am ${formatDateDE(request.reservation_date)} um ${request.reservation_time} für ${request.party_size} Person(en) angelegt.`
                            : `Für ${request.name} wird keine Reservierung angelegt. Der Gast wird nicht automatisch informiert.`}
                    </DialogDescription>
                </DialogHeader>

                {error && (
                    <div className="flex items-start gap-2 rounded-xl bg-status-danger/10 border border-status-danger/25 px-3 py-2">
                        <AlertCircle className="w-4 h-4 text-status-danger shrink-0 mt-0.5" />
                        <p className="text-[12.5px] text-status-danger leading-snug">{error}</p>
                    </div>
                )}

                <DialogFooter className="gap-2 sm:gap-2">
                    <Button variant="outline" onClick={onCancel} disabled={busy} className="h-10 rounded-xl">
                        Abbrechen
                    </Button>
                    <Button
                        onClick={onConfirm}
                        disabled={busy}
                        className={`h-10 rounded-xl gap-1.5 ${isConfirm ? '' : 'bg-status-danger hover:bg-status-danger/90 text-destructive-foreground'}`}
                    >
                        {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                        {isConfirm ? 'Bestätigen' : 'Ablehnen'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}