import React from 'react';
import { format } from 'date-fns';
import { LogIn } from 'lucide-react';
import { useClockInOut } from '@/hooks/useClockInOut';
import ShiftSummarySheet from '@/components/heute/ShiftSummarySheet';

/**
 * Stempel-Kontrolle der Startseite.
 * Logik und Mutationen kommen unverändert aus useClockInOut (wie ClockCard im Dashboard),
 * hier nur die kompakte Form: blauer Knopf zum Einstempeln, grüne Pille zum Ausstempeln.
 */
export default function StampButton({ currentEmployee }) {
    const { active, clockIn, clockOut, isClockingIn, isClockingOut, shiftSummary, setShiftSummary } = useClockInOut(currentEmployee);

    // Ausstempel-Rückmeldung: großes Bottom-Sheet (bleibt 12 s offen, X schließt früher)
    const closeSummary = React.useCallback(() => setShiftSummary(null), [setShiftSummary]);

    if (!currentEmployee) return null;

    const sheet = <ShiftSummarySheet summary={shiftSummary} onClose={closeSummary} />;

    if (!active) {
        return (
            <>
                <button
                    onClick={() => clockIn()}
                    disabled={isClockingIn}
                    className="h-[52px] w-full justify-center px-5 rounded-[14px] bg-primary text-primary-foreground text-[13.5px] font-semibold flex items-center gap-2 transition-transform active:scale-[0.97] disabled:opacity-60 btn-primary-glow"
                >
                    <LogIn className="w-4 h-4" />
                    {isClockingIn ? 'Stempelt…' : 'Einstempeln'}
                </button>
                {sheet}
            </>
        );
    }

    return (
        <>
            <button
                onClick={() => clockOut(active.id)}
                disabled={isClockingOut}
                title="Tippen zum Ausstempeln"
                className="h-[44px] w-full justify-center px-4 rounded-full bg-status-ok/15 border border-status-ok/40 text-status-ok text-[12.5px] font-medium flex items-center gap-2 transition-transform active:scale-[0.97] disabled:opacity-60"
            >
                <span className="w-2 h-2 rounded-full bg-status-ok animate-pulse" />
                {isClockingOut ? 'Stempelt aus…' : `Eingestempelt seit ${format(new Date(active.clock_in), 'HH:mm')}`}
            </button>
            {sheet}
        </>
    );
}