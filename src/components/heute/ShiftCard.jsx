import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, CalendarDays } from 'lucide-react';

/**
 * Schichtkarte: Bereich/Schichtart, Zeitfenster, wer sonst noch da ist
 * und – falls im Stationsplan hinterlegt – die verantwortliche Person.
 */
export default function ShiftCard({ shift, colleagues = [], responsible }) {
    if (!shift) return null;

    const time = `${shift.start_time} bis ${shift.end_time}`;
    const withOthers = colleagues.length > 0 ? `${time} · mit ${colleagues.join(', ')}` : time;

    return (
        <Link
            to="/MyShifts"
            className="block rounded-2xl border border-border/50 bg-card p-4 transition-transform active:scale-[0.99]"
        >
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
    );
}