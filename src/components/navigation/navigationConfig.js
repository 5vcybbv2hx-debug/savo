/**
 * navigationConfig.js — Navigationskonfiguration
 * ⚠️  sidebarPages wird aus sidebarConfig.js importiert — NICHT hier editieren!
 *     Nur additionalPages (Mehr-Drawer) hier pflegen.
 */
import {
    LayoutDashboard, Users, Calendar, ShoppingCart, ClipboardList,
    Sparkles, BookOpen, Package, Boxes, Store, Calculator,
    Wine, Receipt, Euro, Settings, FileText, Wrench, HelpCircle,
    CalendarDays, Clock, Plane, RefreshCw, Shield,
    MapPin, BarChart3, CreditCard, Scale, Trash2, ListChecks,
    LayoutGrid, Database, CalendarClock, Truck, MessageSquare, Target,
    Banknote, BookCopy, Warehouse, Utensils, Siren, User, TrendingUp, Ticket, Gauge, Inbox,
} from 'lucide-react';

// ── SIDEBAR — aus sidebarConfig.js (Builder-sicher) ─────────────────────────
import { sidebarPages } from './sidebarConfig.js';

export const mainNavigation = [
    {
        id: 'main',
        name: 'Navigation',
        pages: sidebarPages,
    },
];

export const additionalPages = [
    // Gutscheine & Auffüllen sind über die Schnellaktionen auf dem Dashboard
    // und den Betrieb-Hub erreichbar — der Drawer bleibt dadurch kurz.
    // Einstellungen & Mehr
    { page: 'ModuleCenter',     name: 'Modulcenter',      icon: LayoutGrid,   permission: 'canViewSettings' },
    { page: 'GaesteAnfragen',   name: 'Gäste-Anfragen',   icon: Inbox,        permission: 'canViewReservations' },
];

// Seiten ohne eigenen Drawer-Eintrag (über TeamHub/BetriebHub/Sidebar erreichbar),
// die aber in der Bottom-Navigation als Tab auflösbar bleiben müssen.
export const tabPages = [
    { page: 'GuestHub',       name: 'Gäste & Tische',    icon: Users,         permission: 'canViewReservations' },
    { page: 'ReservationRequests', name: 'Reservierungsanfragen', icon: Inbox, permission: 'isManager' },
    { page: 'Todos',          name: 'Aufgaben',           icon: ClipboardList, permission: 'canViewTodos' },
    { page: 'Cleaning',       name: 'Putzliste',          icon: Sparkles,      permission: 'canViewCleaning' },
    { page: 'Events',         name: 'Events',             icon: CalendarDays,  permission: 'canViewEvents' },
    { page: 'Wusa',           name: 'Wurstsalat',        icon: Utensils,      permission: 'canViewDashboard' },
    { page: 'DrinkMenu',      name: 'Getränkekarte',      icon: Wine,          permission: 'canViewDrinkMenu' },
    { page: 'AccountingDashboard', name: 'Buchhaltung',   icon: Calculator,    permission: 'canViewAccounting' },
    { page: 'AccountingReceiptStats', name: 'Belege-Statistik', icon: BarChart3, permission: 'canViewAccountingCashbook' },
    { page: 'Employees',      name: 'Mitarbeiter',        icon: Users,         permission: 'canViewEmployees' },
    { page: 'Calendar',       name: 'Schichtplan',        icon: Calendar,      permission: 'canViewShifts' },
    { page: 'TimeManagement', name: 'Zeiterfassung',      icon: Clock,         permission: 'canViewOwnTimeEntries' },
    { page: 'MyArea',         name: 'Mein Bereich',       icon: User,          permission: 'canViewDashboard' },
    { page: 'MyShifts',       name: 'Meine Schichten',    icon: CalendarClock, permission: 'canViewShifts' },
    { page: 'PermissionsNew', name: 'Berechtigungen',     icon: Shield,        permission: 'canEditEmployeePermissions' },
    { page: 'TeamMeeting',    name: 'Teamsitzung',        icon: MessageSquare, permission: 'canViewTeamMeeting' },
    // Reibungs-Log: erreichbar über Dashboard → Auswertungen (kein eigener Drawer-Eintrag)
    { page: 'Reibung',        name: 'Reibung',            icon: Gauge,         permission: 'canViewAccountingCreditors' },
];

// ── KOMBINIERT ────────────────────────────────────────────────────────────────
export const allPages = [
    ...mainNavigation.flatMap(s => s.pages),
    ...additionalPages,
];