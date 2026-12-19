import React, { useEffect } from 'react';
import { CheckCircle2, Clock3, Coffee, Euro } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';

const AUTO_CLOSE_MS = 12000;

/**
 * Große Rückmeldung nach dem Ausstempeln auf der Heute-Seite.
 * Zeigt die Werte unverändert aus useClockInOut (shiftSummary).
 * Bleibt 12 Sekunden offen, X schließt früher.
 */
export default function ShiftSummarySheet({ summary, onClose }) {
    useEffect(() => {
        if (!summary) return;
        const timer = setTimeout(onClose, AUTO_CLOSE_MS);
        return () => clearTimeout(timer);
    }, [summary, onClose]);

    return (
        <Sheet open={!!summary} onOpenChange={open => { if (!open) onClose(); }}>
            <SheetContent side="bottom" className="rounded-t-2xl px-6 pt-6 pb-10">
                {summary && (
                    <div className="space-y-4">
                        {/* Kopf */}
                        <div className="text-center space-y-1">
                            <CheckCircle2 className="w-10 h-10 mx-auto text-status-ok" />
                            <SheetTitle className="text-xl font-bold text-foreground">Schicht beendet</SheetTitle>
                            <p className="text-[13.5px] text-muted-foreground">
                                {summary.clockIn} – {summary.clockOut} Uhr
                            </p>
                        </div>

                        <Separator />

                        {/* Kacheln */}
                        <div className="grid grid-cols-2 gap-3">
                            <div className="rounded-2xl bg-surface p-4 text-center space-y-1">
                                <Clock3 className="w-5 h-5 mx-auto text-primary" />
                                <p className="text-2xl font-bold text-foreground tabular-nums">{summary.paidHours}h</p>
                                <p className="text-[11.5px] text-muted-foreground leading-tight">
                                    Gearbeitet (inkl. {summary.breakMinutes} Min Pause)
                                </p>
                            </div>
                            <div className="rounded-2xl bg-surface p-4 text-center space-y-1">
                                <Coffee className="w-5 h-5 mx-auto text-status-warn" />
                                <p className="text-2xl font-bold text-foreground tabular-nums">{summary.breakMinutes} Min</p>
                                <p className="text-[11.5px] text-muted-foreground leading-tight">
                                    Pause (bis 45 Min mitbezahlt)
                                </p>
                            </div>

                            {/* Verdienst — volle Breite, immer sichtbar */}
                            <div className="col-span-2 rounded-2xl bg-status-ok/10 p-4 text-center space-y-1">
                                <Euro className="w-5 h-5 mx-auto text-status-ok" />
                                <p className="text-3xl font-bold text-status-ok tabular-nums">
                                    {(Number(summary.earned) || 0).toFixed(2).replace('.', ',')} €
                                </p>
                                <p className="text-[12px] text-muted-foreground leading-snug">
                                    {summary.paidHours} h × {Number(summary.hourlyRate) || 16} €/h (Pause bis 45 Min mitbezahlt)
                                </p>
                            </div>
                        </div>

                        {/* Pausen-Details */}
                        {summary.breakDetails?.length > 0 && (
                            <div className="rounded-2xl bg-secondary/50 p-3 space-y-1.5">
                                <p className="text-[11.5px] font-semibold text-muted-foreground flex items-center gap-1">
                                    <Coffee className="w-3 h-3" />
                                    Pausen im Detail:
                                </p>
                                {summary.breakDetails.map((b, i) => (
                                    <div key={i} className="flex justify-between text-[12px] text-muted-foreground">
                                        <span>{b.start} – {b.end || 'laufend'} Uhr</span>
                                        <span className="font-medium tabular-nums">{b.minutes} Min</span>
                                    </div>
                                ))}
                                <div className="border-t border-border/50 pt-1.5 flex justify-between text-[12px] font-semibold text-foreground">
                                    <span>Gesamtpause:</span>
                                    <span className="tabular-nums">{summary.breakMinutes} Min</span>
                                </div>
                            </div>
                        )}

                        <Button className="w-full h-12 rounded-xl bg-primary text-primary-foreground text-[13.5px] font-semibold" onClick={onClose}>
                            Schließen
                        </Button>
                    </div>
                )}
            </SheetContent>
        </Sheet>
    );
}