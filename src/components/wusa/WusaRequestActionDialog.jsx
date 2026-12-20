import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertCircle, Loader2 } from 'lucide-react';

const fmtDate = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || '');
};

/** Kurze Rückfrage vor Übernehmen/Ablehnen. Bleibt bei Fehlern offen und zeigt sie an. */
export default function WusaRequestActionDialog({ open, action, request, busy, error, onCancel, onConfirm }) {
    const isAccept = action === 'accept';
    if (!request) return null;

    return (
        <Dialog open={open} onOpenChange={(value) => { if (!value && !busy) onCancel(); }}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>{isAccept ? 'Bestellung übernehmen?' : 'Bestellung ablehnen?'}</DialogTitle>
                    <DialogDescription>
                        {isAccept
                            ? `Für ${request.name} wird eine Vorbestellung über ${request.quantity} Portion(en) zur Abholung am ${fmtDate(request.pickup_date)} um ${request.pickup_time} angelegt.`
                            : `Für ${request.name} wird keine Vorbestellung angelegt. Der Gast wird nicht automatisch informiert.`}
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
                        className={`h-10 rounded-xl gap-1.5 ${isAccept ? '' : 'bg-status-danger hover:bg-status-danger/90 text-destructive-foreground'}`}
                    >
                        {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                        {isAccept ? 'Übernehmen' : 'Ablehnen'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}