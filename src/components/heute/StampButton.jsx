import React, { useEffect } from 'react';
import { format } from 'date-fns';
import { LogIn, Check } from 'lucide-react';
import { toast } from 'sonner';
import { useClockInOut } from '@/hooks/useClockInOut';

/**
 * Stempel-Kontrolle der Startseite.
 * Logik und Mutationen kommen unverändert aus useClockInOut (wie ClockCard im Dashboard),
 * hier nur die kompakte Form: blauer Knopf zum Einstempeln, grüne Pille zum Ausstempeln.
 */
export default function StampButton({ currentEmployee }) {
    const { active, clockIn, clockOut, isClockingIn, isClockingOut, shiftSummary, setShiftSummary } = useClockInOut(currentEmployee);

    // Rückmeldung nach dem Ausstempeln: kompakt als Toast, danach Summary zurücksetzen
    useEffect(() => {
        if (!shiftSummary) return;
        const message = shiftSummary.earned
            ? `Schicht beendet · ${shiftSummary.paidHours} h · ${shiftSummary.earned} €`
            : `Schicht beendet · ${shiftSummary.paidHours} h`;
        toast.success(message, { duration: 12000, closeButton: true, icon: <Check className="w-4 h-4" /> });
        setShiftSummary(null);
    }, [shiftSummary, setShiftSummary]);

    if (!currentEmployee) return null;

    if (!active) {
        return (
            <button
                onClick={() => clockIn()}
                disabled={isClockingIn}
                className="h-[52px] shrink-0 px-5 rounded-[14px] bg-primary text-primary-foreground text-[13.5px] font-semibold flex items-center gap-2 transition-transform active:scale-[0.97] disabled:opacity-60 btn-primary-glow"
            >
                <LogIn className="w-4 h-4" />
                {isClockingIn ? 'Stempelt…' : 'Einstempeln'}
            </button>
        );
    }

    return (
        <button
            onClick={() => clockOut(active.id)}
            disabled={isClockingOut}
            title="Tippen zum Ausstempeln"
            className="h-[44px] shrink-0 px-4 rounded-full bg-status-ok/15 border border-status-ok/40 text-status-ok text-[12.5px] font-medium flex items-center gap-2 transition-transform active:scale-[0.97] disabled:opacity-60"
        >
            <span className="w-2 h-2 rounded-full bg-status-ok animate-pulse" />
            {isClockingOut ? 'Stempelt aus…' : `Eingestempelt seit ${format(new Date(active.clock_in), 'HH:mm')}`}
        </button>
    );
}