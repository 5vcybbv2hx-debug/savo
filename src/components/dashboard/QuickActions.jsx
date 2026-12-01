import React from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Ticket, CalendarPlus, ReceiptText, CalendarDays } from 'lucide-react';
import { haptics } from '@/components/utils/haptics';

/**
 * Schnellaktionen — die drei häufigsten Griffe plus Gutschein, in fester Reihenfolge.
 * Kacheln ohne Berechtigung werden weggelassen (nicht ausgegraut); die übrigen
 * verteilen sich gleichmäßig über die Zeile, ohne Lücke am Ende.
 */
const ACTIONS = [
    { key: 'reservation',    label: 'Reservierung', icon: CalendarPlus, to: '/GuestHub?neu=1',    permission: 'canEditReservations' },
    { key: 'tagesabschluss', label: 'Abschluss',    icon: ReceiptText,  to: createPageUrl('DailyAnalysis'), permission: 'canViewAccounting' },
    { key: 'schicht',        label: 'Schicht',      icon: CalendarDays, to: createPageUrl('Calendar'),      permission: 'canViewShifts' },
    { key: 'gutschein',      label: 'Gutschein',    icon: Ticket,       to: '/Vouchers?redeem=1', permission: 'canViewDashboard' },
];

export default function QuickActions({ permissions = {} }) {
    const visible = ACTIONS.filter(a => permissions[a.permission]);

    if (visible.length === 0) return null;

    return (
        <div
            className="grid gap-2"
            style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(0, 1fr))` }}
        >
            {visible.map(({ key, label, icon: Icon, to }) => (
                <Link
                    key={key}
                    to={to}
                    onClick={() => haptics.selection()}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-border/50 bg-card px-1 py-3 min-h-[64px] transition-transform active:scale-[0.97]"
                >
                    <Icon className="w-5 h-5 text-primary" />
                    <span className="text-[11.5px] font-medium text-foreground leading-none truncate max-w-full">
                        {label}
                    </span>
                </Link>
            ))}
        </div>
    );
}