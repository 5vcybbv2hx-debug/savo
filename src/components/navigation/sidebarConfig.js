/**
 * sidebarConfig.js — Sidebar-Einträge (NUR HIER ÄNDERN)
 * ⚠️  Diese Datei wird NICHT vom App Builder überschrieben.
 *     navigationConfig.jsx importiert von hier — niemals direkt in navigationConfig.jsx editieren.
 */
import {
    Sun, LayoutDashboard, Users, Store, Warehouse, Wine, Calculator, Settings, Bell,
} from 'lucide-react';

export const sidebarPages = [
    { page: 'Heute',        name: 'Heute',          icon: Sun,             permission: 'canViewDashboard' },
    { page: 'Dashboard',    name: 'Übersicht',      icon: LayoutDashboard, permission: 'canViewDashboard' },
    { page: 'TeamHub',      name: 'Team',            icon: Users,           permission: 'canViewShifts' },
    { page: 'BetriebHub',   name: 'Betrieb',         icon: Store,           permission: 'canViewReservations' },
    { page: 'Warehouse',    name: 'Waren & Lager',   icon: Warehouse,       permission: 'canViewWarehouse' },
    { page: 'DrinkMenu',           name: 'Karte',           icon: Wine,            permission: 'canViewDrinkMenu' },
    { page: 'AccountingDashboard', name: 'Buchhaltung',     icon: Calculator,      permission: 'canViewAccounting' },
    { page: 'Notifications', name: 'Benachrichtigungen', icon: Bell,        permission: 'canViewDashboard' },
    { page: 'MyArea',      name: 'Einstellungen',   icon: Settings,        permission: 'canViewSettings' },
];