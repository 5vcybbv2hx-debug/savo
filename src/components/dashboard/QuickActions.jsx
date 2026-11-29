import React from 'react';
import { Link } from 'react-router-dom';
import { Ticket, RefreshCw, ClipboardCheck, Brush } from 'lucide-react';
import { haptics } from '@/components/utils/haptics';

/**
 * Schnellaktionen — die vier häufigsten Griffe in einem Tipp.
 * Kacheln ohne Berechtigung werden weggelassen (nicht ausgegraut).
 */
const ACTIONS = [
    { key: 'voucher',  label: 'Gutschein', icon: Ticket,         to: '/Vouchers?scan=1',      permission: 'canViewDashboard' },
    { key: 'restock',  label: 'Auffüllen', icon: RefreshCw,      to: '/Warehouse?tab=keller', permission: 'canViewWarehouse' },
    { key: 'rundgang', label: 'Rundgang',  icon: ClipboardCheck, to: '/Warehouse',            permission: 'canViewWarehouse' },
    { key: 'cleaning', label: 'Putzliste', icon: Brush,          to: '/Cleaning',             permission: 'canViewCleaning' },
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
                    className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-border/50 bg-card px-1 py-3 min-h-[72px] transition-transform active:scale-[0.97]"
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