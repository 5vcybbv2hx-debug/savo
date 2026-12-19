import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { base44 } from '@/api/base44Client';
import { motion, AnimatePresence } from 'framer-motion';
import { PullToRefresh } from '@/components/ui/pull-to-refresh';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { haptics } from '@/components/utils/haptics';
import { toast } from 'sonner';
import { ArrowLeft, LogOut, Search, Settings, PanelLeftClose, PanelLeftOpen, Pin, PinOff, Bell } from 'lucide-react';
import { mainNavigation, additionalPages, tabPages, allPages } from '@/components/navigation/navigationConfig';
import { sidebarPages } from '@/components/navigation/sidebarConfig';
// Kurzbeschreibungen der Hub-Bereiche für den mobilen Mehr-Drawer
const HUB_DESCRIPTIONS = {
    Dashboard: 'Übersicht & KPIs',
    TeamHub: 'Mitarbeiter, Schichten & Zeit',
    BetriebHub: 'Gäste, Aufgaben & Betrieb',
    Warehouse: 'Bestand, Bestellung & Inventur',
    Settings: 'App, Profil & Daten',
    Notifications: 'Alle Meldungen',
};

import { useActiveNavigation } from '@/components/navigation/useActiveNavigation';
import { getTopPages } from '@/hooks/usePageTracking';
import { useTabNavigation } from '@/hooks/useTabNavigation';
import NotificationBell from '@/components/notifications/NotificationBell';
import { useSwapInboxCount } from '@/components/shifts/ShiftSwapInboxCard';
import { cn } from "@/lib/utils";
import { useState, useMemo } from 'react';
import { usePermissions } from '@/components/auth/usePermissions';
import PWAInstallPrompt from '@/components/pwa/PWAInstallPrompt';
import OfflineIndicator from '@/components/pwa/OfflineIndicator';
import OfflineSyncManager from '@/components/pwa/OfflineSyncManager';
import ServiceWorkerRegistration from '@/components/pwa/ServiceWorkerRegistration';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import GlobalSearch from '@/components/search/GlobalSearch';
import { loadSavedColors } from '@/components/settings/ColorCustomizer';
import ErrorBoundary from '@/components/error/ErrorBoundary';
import { useAnalytics } from '@/components/analytics/useAnalytics';
import DesktopQuickBar from '@/components/navigation/DesktopQuickBar';
import { useOneSignal, oneSignalLogout } from '@/lib/useOneSignal';
import PushPermissionPrompt from '@/components/pwa/PushPermissionPrompt';
import CallButton from '@/components/emergency/CallButton';
import OlliReactions from '@/components/olli/OlliReactions';
import IncognitoToggle from '@/components/money/IncognitoToggle';
import IncognitoSettingRow from '@/components/money/IncognitoSettingRow';

export default function Layout({ children, currentPageName }) {
    // ── State ────────────────────────────────────────────────────────────────
    const [searchOpen, setSearchOpen] = useState(false);
    const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
        try { const stored = localStorage.getItem('sidebar_collapsed'); return stored !== null ? stored === 'true' : true; } catch { return true; }
    });
    const toggleSidebar = () => {
        setSidebarCollapsed(prev => {
            const next = !prev;
            try {
                localStorage.setItem('sidebar_collapsed', next ? 'true' : 'false');
                window.dispatchEvent(new Event('sidebar-toggle'));
            } catch {}
            return next;
        });
    };
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [menuSearch, setMenuSearch] = useState('');
    const [currentUser, setCurrentUser] = React.useState(null);
    const [company, setCompany] = React.useState(null);
    const [mobileNavPages, setMobileNavPages] = React.useState([]);
    // Optimistic active tab — sofortiges Highlighting beim Tap (vor URL-Wechsel)
    const [optimisticTab, setOptimisticTab] = React.useState(null);

    // ── Pinned Nav (user-customizable bottom tabs) ────────────────────────────
    // v2: Pins aus der alten Version (vor der Rollenlogik) werden einmalig verworfen,
    // damit überall die Rollen-Defaults greifen. Neue Pins speichern unter v2.
    const PINNED_KEY = 'bm_pinned_nav_v2';
    const MAX_PINS = 4;
    const [pinnedPages, setPinnedPages] = React.useState(() => {
        try { localStorage.removeItem('bm_pinned_nav'); } catch {}
        try { return JSON.parse(localStorage.getItem(PINNED_KEY) || 'null'); } catch { return null; }
    });
    const isPinned = (page) => {
        if (pinnedPages) return pinnedPages.includes(page);
        // Auto-Modus: aktuell sichtbare Tabs gelten als "angepinnt"
        return currentNavItems.some(i => i.page === page);
    };
    const togglePin = (page) => {
        setPinnedPages(prev => {
            // Auto-Modus (null): aktuelle effektive Tabs als Basis übernehmen,
            // statt mit leerer Liste zu starten und alle Defaults zu verwerfen.
            const base = prev ?? currentNavItems.map(i => i.page);
            let next;
            if (base.includes(page)) {
                next = base.filter(p => p !== page);
                // Wenn alle entfernt → null (zurück zu Auto)
                if (next.length === 0) next = null;
            } else {
                if (base.length >= MAX_PINS) {
                    toast.error('Navigation voll (max. 4). Erst einen Pin entfernen.');
                    haptics.error();
                    return prev;
                }
                next = [...base, page];
            }
            try { localStorage.setItem(PINNED_KEY, JSON.stringify(next)); } catch {}
            return next;
        });
    };

    // ── Hooks (all hooks before any early returns) ────────────────────────────
    const { isPageActive } = useActiveNavigation();
    const permissions = usePermissions();
    // Aushilfen/Teilzeit: reduzierter "Mehr"-Drawer (nur Suche + Abmelden)
    const leanNav = !permissions.isLoading && !permissions.isAdmin && !permissions.isManager && permissions.employeeRole !== 'Vollzeit';
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { track } = useAnalytics();

    // Badge-Counter für Schichttausch-Posteingang
    const swapInboxCount = useSwapInboxCount(
        permissions.employeeId ? { id: permissions.employeeId } : null
    );
    // Badge-Counter für Mehr-Button (ungelesene Notifications) — teilt Query mit NotificationBell
    const { data: notifData = [] } = useQuery({
        queryKey: ['notifications'],
        // Gleiche Abfrage wie die Glocke: nur eigene + globale Meldungen.
        queryFn: async () => (await base44.functions.invoke('getMyNotifications', {}))?.data?.notifications ?? [],
        enabled: !!currentUser?.email,
        staleTime: 5 * 60_000,
        refetchInterval: 60_000,
    });
    const unreadNotifCount = React.useMemo(() => {
        if (!currentUser?.email) return 0;
        return notifData.filter(n => !n.read_by?.includes(currentUser.email)).length;
    }, [notifData, currentUser?.email]);

    // OneSignal: mit Employee-ID initialisieren sobald eingeloggt
    useOneSignal({
        employeeId: permissions.employeeId,
        isAuthenticated: !!currentUser
    });

    // ── Handlers ─────────────────────────────────────────────────────────────
    const handleRefresh = async () => {
        // Only refetch queries that are currently active (mounted on screen).
        // invalidateQueries() with no args marks ALL queries stale and refetches
        // every active one simultaneously — 20+ parallel API calls can exceed
        // the platform rate limit. refetchQueries({ type: 'active' }) limits
        // the burst to just what's visible, and skips near-static data
        // (employees, articles) that hasn't changed.
        await queryClient.refetchQueries({ type: 'active' });
    };

    // ── Effects ──────────────────────────────────────────────────────────────
    React.useEffect(() => {
        // CompanyInfo is already fetched by App.jsx BrandingLoader and cached in
        // React Query under ['company-info']. Reuse the cache instead of making
        // a duplicate API call on every Layout mount.
        const cachedCompany = queryClient.getQueryData(['company-info']);
        if (cachedCompany?.[0]) {
            setCompany(cachedCompany[0]);
        } else {
            base44.entities.CompanyInfo.list().then(records => {
                if (records?.[0]) setCompany(records[0]);
            }).catch(() => {});
        }

        // User is already fetched via useQuery in Dashboard; reuse if available
        const cachedUser = queryClient.getQueryData(['user']);
        if (cachedUser) {
            setCurrentUser(cachedUser);
            if (cachedUser?.email) {
                const updateNav = () => {
                    const allNavPages = mainNavigation.flatMap(a => a.pages).concat(additionalPages, tabPages);
                    const allowed = allNavPages.map(p => p.page);
                    const top = getTopPages(cachedUser.email, 4, allowed);
                    if (top.length >= 2) {
                        setMobileNavPages(top.map(t => allNavPages.find(p => p.page === t.page)).filter(Boolean));
                    }
                };
                updateNav();
            }
        } else {
            base44.auth.me().then(user => {
                setCurrentUser(user);
                queryClient.setQueryData(['user'], user);
                if (user?.email) {
                    const updateNav = () => {
                        const allNavPages = mainNavigation.flatMap(a => a.pages).concat(additionalPages, tabPages);
                        const allowed = allNavPages.map(p => p.page);
                        const top = getTopPages(user.email, 4, allowed);
                        if (top.length >= 2) {
                            setMobileNavPages(top.map(t => allNavPages.find(p => p.page === t.page)).filter(Boolean));
                        }
                    };
                    updateNav();
                }
            }).catch(() => {});
        }

        const handleKeyDown = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                e.preventDefault();
                setSearchOpen(true);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [queryClient]);

    React.useEffect(() => { loadSavedColors(); }, []);

    // Theme sync (index.html script handles initial flash-prevention;
    // this effect handles runtime theme changes e.g. from Settings page)
    React.useEffect(() => {
        const applyTheme = () => {
            const t = localStorage.getItem('theme') || 'dark';
            const root = document.documentElement;
            if (t === 'light') {
                root.classList.remove('dark');
            } else if (t === 'dark') {
                root.classList.add('dark');
            } else {
                root.classList.toggle('dark', window.matchMedia('(prefers-color-scheme: dark)').matches);
            }
        };
        applyTheme();
        // Listen for storage events (theme changed in another tab)
        window.addEventListener('storage', applyTheme);
        return () => window.removeEventListener('storage', applyTheme);
    }, []);


    // Drawer: strukturierte Bereiche mit Unterseiten (nicht Hub-Einträge)
    // Menü-Suche: filtert alle Seiten nach Name (Sicherheitsnetz für Seiten außerhalb der Hubs)
    const searchResults = useMemo(() => {
        const q = menuSearch.trim().toLowerCase();
        if (!q) return [];
        return allPages.filter(p => permissions[p.permission] && p.name.toLowerCase().includes(q));
    }, [menuSearch]);
    const getPageName = (pageName) => [...allPages, ...tabPages].find(p => p.page === pageName)?.name || 'BarManager';
    const primaryPages = mainNavigation.flatMap(a => a.pages).map(p => p.page);
    const isRootPage = primaryPages.includes(currentPageName);

    // Build current mobile nav items for tab navigation hook
    const allNavPages = mainNavigation.flatMap(a => a.pages).concat(additionalPages, tabPages);

    // Role-based default bottom tabs
    // Standardreihenfolge der unteren Leiste. Manuell gepinnte Tabs haben weiterhin Vorrang.
    const getRoleDefaultTabs = () => {
        if (permissions.isAdmin || permissions.isManager) {
            // Manager: Heute, Betrieb, Buchhaltung
            return ['Heute', 'BetriebHub', 'AccountingDashboard'];
        }
        if (permissions.employeeRole === 'Vollzeit') {
            // Vollzeit: Heute, Lager
            return ['Heute', 'Warehouse'];
        }
        // Aushilfe / Teilzeit / Orga: nur Heute — alles andere liegt unter "Mehr"
        return ['Heute'];
    };

    const defaultPages = getRoleDefaultTabs();
    // Priorität: 1. Manuell gepinnt  2. Automatisch (meistbesucht)  3. Rolle-Default
    const currentNavItems = (() => {
        if (pinnedPages && pinnedPages.length > 0) {
            return pinnedPages.map(p => allNavPages.find(i => i.page === p)).filter(Boolean);
        }
        if (mobileNavPages.length >= 2) return mobileNavPages;
        return defaultPages.map(p => allNavPages.find(i => i.page === p)).filter(Boolean);
    })();

    // canPin: abhängig von effektiver Tab-Liste (Pins oder Auto-Default)
    const canPin = (pinnedPages ?? currentNavItems.map(i => i.page)).length < MAX_PINS;

    // Hub-Liste für den Mehr-Drawer — alle berechtigten Seiten bleiben sichtbar;
    // gepinnte werden nur markiert (Pin gefüllt, Titel in Primärfarbe).
    const hubItems = sidebarPages.filter(p => permissions[p.permission]);

    const { navigateToTab, getActiveTab } = useTabNavigation(currentNavItems);

    // Clear optimistic state when the real URL settles
    React.useEffect(() => {
        setOptimisticTab(null);
    }, [currentPageName]);

    // Determine active tab: use optimistic value first, then real URL
    const activeTabPage = optimisticTab || getActiveTab();
    const isTabActive = (page) => activeTabPage === page || (!activeTabPage && isPageActive(page));

    return (
        <ErrorBoundary>
            <div className="min-h-screen bg-background" onContextMenu={(e) => e.preventDefault()}>
                <ServiceWorkerRegistration />
                <PWAInstallPrompt />
                <OfflineIndicator />
                <OfflineSyncManager />

                {/* Fixed Top Header */}
                <header className="md:hidden fixed top-0 left-0 right-0 z-40 bg-card/95 border-b border-border/50 backdrop-blur-xl pt-safe">
                    <div className="flex items-center gap-3 px-3 py-3">

                        {/* Mobile: Zurück-Button */}
                        {!isRootPage && (
                            <button
                                onClick={() => navigate(-1)}
                                className="md:hidden flex items-center justify-center w-10 h-10 rounded-lg hover:bg-accent/50 active:bg-accent text-muted-foreground hover:text-foreground transition-all"
                                title="Zurück"
                            >
                                <ArrowLeft className="w-5 h-5" />
                            </button>
                        )}
                        <h1 className="text-lg font-bold text-foreground flex-1">
                            {getPageName(currentPageName)}
                        </h1>
                        {/* Auge für den Inkognito-Modus — auf „Heute" sitzt es in der
                            dortigen Kopfzeile links neben Olli und dem Hörer. */}
                        {currentPageName !== 'Heute' && <IncognitoToggle />}

                    </div>
                </header>

                {/* Global Search */}
                <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />

                {/* Desktop Sidebar */}
                <aside className={`hidden md:flex md:flex-col md:fixed md:inset-y-0 transition-all duration-300 ${sidebarCollapsed ? 'md:w-16' : 'md:w-72'}`}>
                    <div className="flex flex-col flex-grow bg-card border-r border-border/50 pt-8 overflow-y-auto backdrop-blur-xl">
                        {/* Logo + Collapse-Toggle */}
                        <div className="flex items-center justify-between px-3 mb-6">
                            <Link to={createPageUrl('Dashboard')} className={`flex items-center gap-3 group transition-all ${sidebarCollapsed ? 'justify-center w-full' : ''}`}>
                                <div className="w-10 h-10 rounded-2xl flex items-center justify-center shadow-lg shrink-0"
                                    style={{ background: 'linear-gradient(135deg, var(--brand-from), var(--brand-via))', boxShadow: '0 4px 20px color-mix(in srgb, var(--brand-from) 30%, transparent)' }}>
                                    {currentUser && company?.logo_url
                                        ? <img src={company.logo_url} alt="Logo" className="w-8 h-8 object-contain rounded" />
                                        : <span className="font-bold text-lg" style={{ color: 'var(--brand-fg)' }}>{company?.company_name?.[0] || 'B'}</span>
                                    }
                                </div>
                                {!sidebarCollapsed && <span className="text-lg font-bold text-foreground tracking-tight">BarManager</span>}
                            </Link>
                            {!sidebarCollapsed && (
                                <button onClick={toggleSidebar} title="Sidebar einklappen"
                                    className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-all">
                                    <PanelLeftClose className="w-4 h-4" />
                                </button>
                            )}
                        </div>
                        {sidebarCollapsed && (
                            <div className="flex justify-center mb-4">
                                <button onClick={toggleSidebar} title="Sidebar ausklappen"
                                    className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-all">
                                    <PanelLeftOpen className="w-4 h-4" />
                                </button>
                            </div>
                        )}

                        {/* Search Bar */}
                        <div className={`px-4 mb-6 ${sidebarCollapsed ? 'hidden' : ''}`}>
                            <button
                                onClick={() => setSearchOpen(true)}
                                className="w-full flex items-center gap-3 px-4 py-2 rounded-xl bg-secondary/50 hover:bg-secondary text-muted-foreground hover:text-foreground transition-all border border-border/50"
                            >
                                <Search className="w-4 h-4" />
                                <span className="text-sm flex-1 text-left">Suche...</span>
                                <kbd className="px-2 py-1 text-xs bg-background border border-border/50 rounded">⌘K</kbd>
                            </button>
                        </div>

                        {/* Navigation Sections */}
                        <nav className="flex-1 px-4 space-y-6 overflow-y-auto">
                            {mainNavigation.map((section) => {
                                const visibleItems = section.pages.filter(item => permissions[item.permission]);
                                if (visibleItems.length === 0) return null;

                                return (
                                    <div key={section.id}>
                                        {!sidebarCollapsed && visibleItems.length > 1 && (
                                            <h3 className="px-3 text-[13.5px] font-medium text-foreground tracking-tight mb-3">
                                                {section.name}
                                            </h3>
                                        )}
                                        <div className="space-y-1">
                                            {visibleItems.map((item) => {
                                                const isActive = isPageActive(item.page);
                                                return (
                                                    <Link
                                                        key={item.name}
                                                        to={createPageUrl(item.page)}
                                                        title={sidebarCollapsed ? item.name : undefined}
                                                        className={cn(
                                                            "flex items-center gap-3 rounded-xl text-sm font-medium transition-all",
                                                            sidebarCollapsed ? "justify-center px-2 py-3" : "px-4 py-3",
                                                            isActive 
                                                                ? "shadow-lg" 
                                                                : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                                                        )}
                                                        style={isActive ? {
                                                            background: 'linear-gradient(to right, var(--brand-from), var(--brand-via))',
                                                            color: 'var(--brand-fg)'
                                                        } : {}}
                                                    >
                                                        <item.icon className="w-5 h-5 shrink-0" />
                                                        {!sidebarCollapsed && item.name}
                                                    </Link>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                            
                            {/* Weitere Seiten nur im Mehr-Drawer — nicht in der Sidebar */}
                        </nav>

                        {/* Footer */}
                        <div className={`border-t border-border/50 space-y-3 ${sidebarCollapsed ? 'p-2' : 'p-4'}`}>
                            <div className="flex items-center justify-center gap-2">
                                {currentUser && (
                                    <NotificationBell userEmail={currentUser.email} userRole={currentUser.role} employeeId={permissions.employeeId} />
                                )}
                                <IncognitoToggle />
                            </div>
                            {!sidebarCollapsed && (
                                <div className="px-4 py-3 rounded-xl bg-gradient-to-br from-status-warn/10 to-status-warn/10 border border-status-warn/20 backdrop-blur">
                                    <p className="text-sm font-bold text-status-warn">Bar Management</p>
                                    <p className="text-xs text-muted-foreground mt-0.5">
                                        {permissions.employeeRole || 'Alles im Griff'}
                                    </p>
                                </div>
                            )}
                            <button
                                onClick={async () => { await oneSignalLogout(); base44.auth.logout(); }}
                                title="Abmelden"
                                className={`w-full flex items-center justify-center gap-2 rounded-xl bg-secondary/50 hover:bg-secondary text-muted-foreground hover:text-foreground transition-all text-sm font-medium border border-border/50 ${sidebarCollapsed ? 'px-2 py-3' : 'px-4 py-3'}`}
                            >
                                <LogOut className="w-4 h-4" />
                                {!sidebarCollapsed && 'Abmelden'}
                            </button>
                        </div>
                    </div>
                </aside>

                {/* Mobile Bottom Navigation — Stack-aware + Optimistic */}
                <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-card/95 border-t border-border/50 pb-safe shadow-2xl backdrop-blur-xl">
                    <div className="flex items-stretch justify-around px-1 pt-1.5 pb-1">
                        {permissions.isLoading && [0, 1, 2, 3].map(i => (
                            <div key={`ph-${i}`} className="flex flex-col items-center justify-center gap-1 py-1.5 flex-1 min-h-[52px]">
                                <div className="w-5 h-5 rounded-md bg-surface" />
                                <div className="w-9 h-2 rounded bg-surface" />
                            </div>
                        ))}
                        {!permissions.isLoading && currentNavItems.map(item => {
                            if (!permissions[item.permission]) return null;
                            const active = isTabActive(item.page);
                            return (
                                <button
                                    key={item.page}
                                    onClick={() => {
                                        haptics.selection();
                                        setOptimisticTab(item.page);
                                        navigateToTab(item.page);
                                    }}
                                    aria-label={item.name}
                                    aria-current={active ? 'page' : undefined}
                                    className={cn(
                                        'relative flex flex-col items-center justify-center gap-1 py-1.5 flex-1 rounded-xl transition-all duration-150 min-h-[52px] min-w-0 active:scale-95',
                                        active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                                    )}
                                >
                                    {/* Active indicator pill */}
                                    {active && (
                                        <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[3px] rounded-full bg-primary" />
                                    )}
                                    <div className="relative flex items-center justify-center w-9 h-9 rounded-xl transition-all duration-150">
                                        <item.icon className={cn(
                                            'transition-all duration-150',
                                            active ? 'w-[22px] h-[22px]' : 'w-5 h-5'
                                        )} />
                                        {/* Badge: ShiftSwap */}
                                        {item.page === 'ShiftSwaps' && swapInboxCount > 0 && (
                                            <span className="absolute -top-1 -right-1.5 min-w-[16px] h-4 bg-destructive rounded-full text-[9px] text-destructive-foreground flex items-center justify-center font-bold leading-none px-1">
                                                {swapInboxCount > 9 ? '9+' : swapInboxCount}
                                            </span>
                                        )}
                                    </div>
                                    <span className={cn(
                                        'text-[10px] leading-none tracking-tight truncate max-w-full px-1 transition-all duration-150',
                                        active ? 'font-semibold' : 'font-medium'
                                    )}>
                                        {item.name}
                                    </span>
                                </button>
                            );
                        })}

                        {/* Mehr-Button */}
                        <button
                            onClick={() => { haptics.selection(); setSettingsOpen(true); }}
                            aria-label="Mehr"
                            className={cn(
                                'relative flex flex-col items-center justify-center gap-1 py-1.5 flex-1 rounded-xl transition-all duration-150 min-h-[52px] min-w-0 active:scale-95',
                                settingsOpen ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                            )}
                        >
                            <div className="relative flex items-center justify-center w-9 h-9 rounded-xl">
                                <Settings className="w-5 h-5" />
                                {unreadNotifCount > 0 && (
                                    <span className="absolute -top-1 -right-1.5 min-w-[16px] h-4 bg-destructive rounded-full text-[9px] text-destructive-foreground flex items-center justify-center font-bold leading-none px-1">
                                        {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                                    </span>
                                )}
                            </div>
                            <span className="text-[10px] leading-none tracking-tight font-medium">Mehr</span>
                        </button>
                    </div>
                </nav>

                {/* Mehr-Drawer — alle Bereiche geordnet */}
                <Drawer open={settingsOpen} onOpenChange={setSettingsOpen}>
                    <DrawerContent className="bg-card border-border max-h-[85vh]">
                    <DrawerHeader className="border-b border-border pb-3">
                        <div className="flex items-center justify-between">
                            <DrawerTitle className="text-foreground text-base">{leanNav ? 'Mehr' : 'Alle Bereiche'}</DrawerTitle>
                            {!leanNav && pinnedPages && pinnedPages.length > 0 && (
                                <button
                                    onClick={() => {
                                        setPinnedPages(null);
                                        try { localStorage.removeItem(PINNED_KEY); } catch {}
                                    }}
                                    className="text-[10px] text-muted-foreground hover:text-destructive transition-colors flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-destructive/10"
                                >
                                    <PinOff className="w-3 h-3" />
                                    Pins zurücksetzen
                                </button>
                            )}
                        </div>
                        {!leanNav && (
                            <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1">
                                <Pin className="w-3 h-3" />
                                {canPin ? 'Pin tippen, um einen Bereich unten in der Navigation anzuheften.' : 'Navigation voll (max. 4 Pins).'}
                            </p>
                        )}
                    </DrawerHeader>

                    {/* Suche über alle Seiten */}
                    <div className="px-4 pt-3">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                            <input
                                type="text"
                                value={menuSearch}
                                onChange={(e) => setMenuSearch(e.target.value)}
                                placeholder={leanNav ? 'Direkt zu einer Seite…' : 'Seite suchen…'}
                                className="w-full pl-9 pr-3 h-10 rounded-xl bg-secondary/50 border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50"
                            />
                        </div>
                    </div>

                    <div className="overflow-y-auto px-4 pt-3 pb-6">
                        {menuSearch.trim() ? (
                            <div className="space-y-1">
                                <p className="text-[13.5px] font-medium text-foreground tracking-tight mb-2 px-1">
                                    {searchResults.length === 1 ? '1 Treffer' : `${searchResults.length} Treffer`}
                                </p>
                                {searchResults.map(item => (
                                    <Link
                                        key={item.page}
                                        to={createPageUrl(item.page)}
                                        onClick={() => { haptics.selection(); setSettingsOpen(false); }}
                                        className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-secondary/60 active:bg-secondary transition-colors"
                                    >
                                        <item.icon className="w-4 h-4 text-muted-foreground shrink-0" />
                                        <span className="text-sm font-medium text-foreground truncate">{item.name}</span>
                                        {isPageActive(item.page) && (
                                            <span className="ml-auto text-[10px] text-primary font-semibold shrink-0">aktiv</span>
                                        )}
                                    </Link>
                                ))}
                                {searchResults.length === 0 && (
                                    <p className="text-sm text-muted-foreground py-6 text-center">Keine Treffer für „{menuSearch.trim()}“</p>
                                )}
                            </div>
                        ) : leanNav ? (
                            <Link
                                to={createPageUrl('Notifications')}
                                onClick={() => { haptics.selection(); setSettingsOpen(false); }}
                                className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-secondary/60 active:bg-secondary transition-colors"
                            >
                                <Bell className="w-4 h-4 text-muted-foreground shrink-0" />
                                <span className="text-sm font-medium text-foreground flex-1">Benachrichtigungen</span>
                                {unreadNotifCount > 0 && (
                                    <span className="text-[11px] font-semibold text-primary">{unreadNotifCount}</span>
                                )}
                            </Link>
                        ) : (
                            <div className="space-y-1.5">
                                {hubItems.map(item => {
                                    const pinned = isPinned(item.page);
                                    const active = isPageActive(item.page);
                                    return (
                                        <div key={item.page} className="flex items-center gap-1.5">
                                            <Link
                                                to={createPageUrl(item.page)}
                                                onClick={() => { haptics.selection(); setSettingsOpen(false); }}
                                                className={cn(
                                                    'flex flex-1 items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors min-w-0',
                                                    active
                                                        ? 'bg-primary/10 border-primary/25'
                                                        : 'border-transparent hover:bg-secondary/50 active:bg-secondary'
                                                )}
                                            >
                                                <div className={cn(
                                                    'w-9 h-9 rounded-xl flex items-center justify-center shrink-0',
                                                    active ? 'bg-primary/15 text-primary' : 'bg-secondary/60 text-foreground'
                                                )}>
                                                    <item.icon className="w-[18px] h-[18px]" />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className={cn('text-sm font-semibold', pinned || active ? 'text-primary' : 'text-foreground')}>
                                                        {item.name}
                                                    </p>
                                                    <p className="text-[11px] text-muted-foreground truncate">
                                                        {HUB_DESCRIPTIONS[item.page] || ''}
                                                    </p>
                                                </div>
                                            </Link>
                                            <button
                                                onClick={(e) => { e.preventDefault(); haptics.selection(); togglePin(item.page); }}
                                                title={pinned ? 'Aus Navigation entfernen' : canPin ? 'In Navigation anheften' : 'Navigation voll (max. 4)'}
                                                className={cn(
                                                    'w-8 h-8 rounded-full flex items-center justify-center shrink-0 border transition-colors',
                                                    pinned
                                                        ? 'bg-primary text-primary-foreground border-primary'
                                                        : canPin
                                                            ? 'bg-card text-muted-foreground border-border hover:text-primary hover:border-primary/50'
                                                            : 'bg-card text-muted-foreground/30 border-border/30 cursor-not-allowed'
                                                )}
                                            >
                                                <Pin className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Inkognito-Modus — gleicher Schalter wie das Auge in der Kopfzeile */}
                        <div className="pt-3 mt-3 border-t border-border">
                            <IncognitoSettingRow />
                        </div>

                        {/* Abmelden */}
                        <div className="pt-4 mt-4 border-t border-border">
                            <button
                                onClick={async () => { haptics.light(); await oneSignalLogout(); base44.auth.logout(); setSettingsOpen(false); }}
                                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-secondary/50 text-muted-foreground text-sm font-medium border border-border/50"
                            >
                                <LogOut className="w-4 h-4" />
                                Abmelden
                            </button>
                        </div>
                    </div>
                </DrawerContent>
                </Drawer>

                {/* Push-Benachrichtigungen Einmal-Prompt */}
                <PushPermissionPrompt employeeId={permissions.employeeId} isAuthenticated={!!currentUser} />

                {/* KI-Assistent (nur Manager) */}
                

                {/* Desktop Schnellzugriff-Leiste */}
                <DesktopQuickBar />

                {/* Anruf-Button — auf "Heute" sitzt der Hörer bereits in der Kopfzeile */}
                {currentPageName !== 'Heute' && <CallButton />}

                {/* Olli-Reaktionen (Hüpfer/Nicken + Spruch) */}
                <OlliReactions />

                {/* Main Content */}
                <main className={`transition-all duration-300 ${sidebarCollapsed ? 'md:pl-16' : 'md:pl-72'} pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-12`}>
                    <PullToRefresh onRefresh={handleRefresh}>
                        <AnimatePresence mode="wait">
                            <motion.div
                                key={currentPageName}
                                initial={{ opacity: 0, y: isRootPage ? 8 : 12, x: isRootPage ? 0 : 16 }}
                                animate={{ opacity: 1, y: 0, x: 0 }}
                                exit={{ opacity: 0, y: isRootPage ? -4 : 0, x: isRootPage ? 0 : -16 }}
                                transition={{ duration: 0.22, ease: [0.25, 0.46, 0.45, 0.94] }}
                                className="pt-[calc(4rem+env(safe-area-inset-top))] md:pt-0"
                            >
                                {children}
                            </motion.div>
                        </AnimatePresence>
                    </PullToRefresh>
                </main>
            </div>
        </ErrorBoundary>
    );
}