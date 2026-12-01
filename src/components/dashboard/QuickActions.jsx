import React from 'react';
import { Link } from 'react-router-dom';
import { Ticket, RefreshCw, ClipboardCheck, Brush, CalendarPlus, BarChart3, CalendarDays } from 'lucide-react';
import { haptics } from '@/components/utils/haptics';
import { EMPLOYEE_ROLES } from '@/components/auth/roleConfig';

/**
 * Schnellaktionen — die häufigsten Griffe in einem Tipp.
 * Kacheln ohne Berechtigung werden weggelassen (nicht ausgegraut).
 * Auf schmalen Displays bleibt die Zeile einreihig und scrollt horizontal.
 * Die Reihenfolge folgt dem Arbeitsablauf der Rolle.
 */
const ACTIONS = [
    { key: 'gutschein',      label: 'Gutschein',    icon: Ticket,         to: '/Vouchers?redeem=1',     permission: 'canViewDashboard' },
    { key: 'auffuellen',     label: 'Auffüllen',    icon: RefreshCw,      to: '/Warehouse?tab=keller',  permission: 'canViewWarehouse' },
    { key: 'rundgang',       label: 'Rundgang',     icon: ClipboardCheck, to: '/Warehouse',             permission: 'canViewWarehouse' },
    { key: 'putzliste',      label: 'Putzliste',    icon: Brush,          to: '/Cleaning',              permission: 'canViewCleaning' },
    { key: 'reservation',    label: 'Reservierung', icon: CalendarPlus,   to: '/GuestHub?neu=1',        permission: 'canEditReservations' },
    { key: 'tagesabschluss', label: 'Abschluss',    icon: BarChart3,      to: '/DailyAnalysis',         permission: 'canViewAnalytics' },
    { key: 'schicht',        label: 'Schicht',      icon: CalendarDays,   to: '/Calendar',              permission: 'canViewShifts' },
];

const ROLE_ORDER = {
    [EMPLOYEE_ROLES.MANAGER]:   ['rundgang', 'reservation', 'tagesabschluss', 'putzliste', 'gutschein', 'auffuellen', 'schicht'],
    [EMPLOYEE_ROLES.VOLLZEIT]:  ['gutschein', 'auffuellen', 'putzliste', 'reservation', 'rundgang', 'schicht'],
    [EMPLOYEE_ROLES.BARKEEPER]: ['gutschein', 'auffuellen', 'putzliste', 'rundgang', 'reservation', 'tagesabschluss'],
    [EMPLOYEE_ROLES.AUSHILFE]:  ['auffuellen', 'rundgang', 'putzliste', 'gutschein'],
    [EMPLOYEE_ROLES.ORGA]:      ['reservation', 'gutschein', 'rundgang', 'schicht'],
};

export default function QuickActions({ permissions = {} }) {
    const role = permissions.isAdmin || permissions.isManager
        ? EMPLOYEE_ROLES.MANAGER
        : permissions.employeeRole;

    const allowed = ACTIONS.filter(a => permissions[a.permission]);
    const order = ROLE_ORDER[role] || [];
    const visible = order.length === 0
        ? allowed
        : [
            ...order.map(key => allowed.find(a => a.key === key)).filter(Boolean),
            ...allowed.filter(a => !order.includes(a.key)),
        ];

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