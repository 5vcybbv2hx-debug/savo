import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Copy, MessageCircle, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { buildGuestMessage, buildWhatsAppLink } from '@/lib/guestWhatsApp';

const isAccept = (outcome) => outcome === 'confirm' || outcome === 'accept';

/** Fertiger WhatsApp-Text an den Gast — kopierbar und ein Tipp öffnet wa.me. */
export default function GuestWhatsAppDialog({ open, kind, request, outcome, onClose }) {
    if (!request) return null;

    const message = buildGuestMessage(kind, request, outcome);
    const link = buildWhatsAppLink(kind, request, outcome);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(message);
            toast.success('Text kopiert');
        } catch {
            toast.error('Kopieren nicht möglich');
        }
    };

    return (
        <Dialog open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Gast informieren</DialogTitle>
                    <DialogDescription>
                        {isAccept(outcome) ? 'Zusage' : 'Absage'} für {request.name}
                    </DialogDescription>
                </DialogHeader>

                <textarea
                    readOnly
                    value={message}
                    rows={6}
                    onFocus={(e) => e.target.select()}
                    className="w-full text-[13px] text-foreground leading-relaxed rounded-xl bg-surface px-3 py-3 border border-border resize-none focus:outline-none"
                />

                {!link && (
                    <div className="flex items-start gap-2 rounded-xl bg-status-warn/10 border border-status-warn/25 px-3 py-2">
                        <AlertCircle className="w-4 h-4 text-status-warn shrink-0 mt-0.5" />
                        <p className="text-[12.5px] text-status-warn leading-snug">
                            Keine gültige Telefonnummer hinterlegt — bitte den Gast anders informieren.
                        </p>
                    </div>
                )}

                <DialogFooter className="gap-2 sm:gap-2">
                    <Button variant="outline" onClick={copy} className="h-10 rounded-xl gap-1.5">
                        <Copy className="w-4 h-4" />Kopieren
                    </Button>
                    {link ? (
                        <Button asChild className="h-10 rounded-xl gap-1.5">
                            <a href={link} target="_blank" rel="noopener noreferrer">
                                <MessageCircle className="w-4 h-4" />Per WhatsApp senden
                            </a>
                        </Button>
                    ) : (
                        <Button onClick={onClose} className="h-10 rounded-xl">Fertig</Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}