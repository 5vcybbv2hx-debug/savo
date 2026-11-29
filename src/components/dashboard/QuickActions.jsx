import React from 'react';
import { Link } from 'react-router-dom';
import { Ticket, RefreshCw, ClipboardCheck, Brush, CalendarPlus } from 'lucide-react';
import { haptics } from '@/components/utils/haptics';

/**
 * Schnellaktionen — die häufigsten Griffe in einem Tipp.
 * Kacheln ohne Berechtigung werden weggelassen (nicht ausgegraut).
 * Auf schmalen Displays bleibt die Zeile einreihig und scrollt horizontal.
 */
const ACTIONS = [
    { key: 'voucher',     label: 'Gutschein',    icon: Ticket,         to: '/Vouchers?redeem=1',    permission: 'canViewDashboard' },
    { key: 'restock',     label: 'Auffüllen',    icon: RefreshCw,      to: '/Warehouse?tab=keller', permission: 'canViewWarehouse' },
    { key: 'rundgang',    label: 'Rundgang',     icon: ClipboardCheck, to: '/Warehouse',            permission: 'canViewWarehouse' },
    { key: 'cleaning',    label: 'Putzliste',    icon: Brush,          to: '/Cleaning',             permission: 'canViewCleaning' },
    { key: 'reservation', label: 'Reservierung', icon: CalendarPlus,   to: '/GuestHub?neu=1',       permission: 'canEditReservations' },
];

export default function QuickActions({ permissions = {} }) {
    const visible = ACTIONS.filter(a => permissions[a.permission]);
    if (visible.length === 0) return null;

    return (
        <div className="flex gap-2 overflow-x-auto scrollbar-hide">
            {visible.map(({ key, label, icon: Icon, to }) => (
                <Link
                    key={key}
                    to={to}
                    onClick={() => haptics.selection()}
                    className="flex flex-col items-center justify-center gap-1.5 flex-1 shrink-0 min-w-[72px] rounded-2xl border border-border/50 bg-card px-1 py-3 min-h-[72px] transition-transform active:scale-[0.97]"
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