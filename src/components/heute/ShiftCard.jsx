import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, CalendarDays, ArrowLeftRight } from 'lucide-react';

/**
 * Schichtkarte: Bereich/Schichtart, Zeitfenster, wer sonst noch da ist
 * und – falls im Stationsplan hinterlegt – die verantwortliche Person.
 */
export default function ShiftCard({ shift, colleagues = [], responsible }) {
    if (!shift) return null;

    const time = `${shift.start_time} bis ${shift.end_time}`;
    const withOthers = colleagues.length > 0 ? `${time} · mit ${colleagues.join(', ')}` : time;

    return (
        <div className="rounded-2xl border border-border/50 bg-card p-4">
            <Link to="/MyShifts" className="block transition-transform active:scale-[0.99]">
                <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-surface flex items-center justify-center shrink-0">
                        <CalendarDays className="w-5 h-5 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] font-medium text-foreground truncate">
                            {shift.shift_type || 'Schicht'}
                        </p>
                        <p className="text-[12px] text-muted-foreground mt-0.5 truncate">{withOthers}</p>
                        {responsible && (
                            <p className="text-[12px] text-muted-foreground mt-0.5 truncate">
                                Verantwortlich: {responsible}
                            </p>
                        )}
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground/60 shrink-0 mt-2" />
                </div>
            </Link>
            <Link
                to="/MyShifts?tausch=1"
                className="mt-2 flex items-center gap-1.5 border-t border-border/40 pt-2 text-[12px] font-medium text-primary transition-opacity active:opacity-70"
            >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Tauschen
            </Link>
        </div>
    );
}