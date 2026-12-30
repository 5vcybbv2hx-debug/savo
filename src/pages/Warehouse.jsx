import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { usePermissions } from '@/components/auth/usePermissions';
import PermissionDenied from '@/components/auth/PermissionDenied';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { STALE } from '@/lib/queryUtils';
import { format } from 'date-fns';
import {
    Package, RefreshCw, ShoppingCart, ShoppingBasket, Layers,
    Building2, TrendingDown, ClipboardCheck, AlertTriangle, FileScan,
    PackageCheck, Square, Inbox, CheckCircle2, AlertTriangle as AlertTriangleIcon, Minus, Plus, Database
} from 'lucide-react';
import { cn } from '@/lib/utils';
import PageHeader from '@/components/ui/PageHeader';
import { sendPushNotification } from '@/lib/pushService';
import { transferKellerToTheke, reduceCurrentStock } from '@/lib/stockSync';
import { countOpenRestockArticles } from '@/lib/restockNeed';
import { loadOpenRestockItems } from '@/lib/restockCarryover';
import KellerTab from '@/components/storage/KellerTab';
import WarehouseQuickLinks from '@/components/warehouse/WarehouseQuickLinks';
import { useSwipeNavigation } from '@/hooks/useSwipeNavigation';

function StatBadge({ count, variant = 'default' }) {
    if (!count) return null;
    return (
        <span className={cn(
            'ml-auto text-xs font-bold px-2 py-0.5 rounded-full',
            variant === 'warning' ? 'bg-status-warn/20 text-status-warn' :
            variant === 'danger'  ? 'bg-destructive/20 text-destructive' :
                                    'bg-primary/20 text-primary'
        )}>
            {count}
        </span>
    );
}

function NavCard({ icon: Icon, label, description, page, badge, badgeVariant, disabled, onClick }) {
    const navigate = useNavigate();
    return (
        <button
            onClick={onClick || (() => navigate(createPageUrl(page)))}
            disabled={disabled}
            className={cn(
                'flex items-center gap-4 w-full p-4 rounded-xl border text-left transition-all active:scale-[0.98]',
                disabled
                    ? 'opacity-40 cursor-not-allowed bg-card border-border/30'
                    : 'bg-card border-border/50 hover:border-border hover:bg-accent/20 cursor-pointer'
            )}
        >
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground">{label}</p>
                {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
            </div>
            {badge !== undefined && (
                <StatBadge count={badge} variant={badgeVariant} />
            )}
        </button>
    );
}

export default function Warehouse() {
    const permissions = usePermissions();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [searchParams] = useSearchParams();
    const [activeTab, setActiveTab] = useState(searchParams.get('tab') === 'keller' ? 'keller' : 'bereiche'); // 'bereiche' | 'keller'

    // Sync searchParams → activeTab (falls die Page schon gemountet ist und nur der Query-Param wechselt)
    useEffect(() => {
        if (searchParams.get('tab') === 'keller') setActiveTab('keller');
    }, [searchParams]);

    // Wisch-Navigation zwischen Tabs (nur Mobile, nur wenn Keller-Tab sichtbar)
    const canSwipe = permissions.canViewRestock;
    const swipeHandlers = useSwipeNavigation({
        onLeft: () => { if (canSwipe && activeTab === 'bereiche') setActiveTab('keller'); },
        onRight: () => { if (activeTab === 'keller') setActiveTab('bereiche'); },
        enabled: canSwipe,
    });

    const today = format(new Date(), 'yyyy-MM-dd');

    // Artikel (Niedrigbestand)
    const { data: articles = [] } = useQuery({
        queryKey: ['articles-warehouse'],
        queryFn: () => base44.entities.Article.filter({ is_active: true }, 'name', 500),
        staleTime: STALE.LONG,
        enabled: permissions.canViewWarehouse,
    });

    // Offene Bestellungen
    const { data: orders = [] } = useQuery({
        queryKey: ['shopping-open'],
        queryFn: async () => {
            const [offen, bestellt] = await Promise.all([
                base44.entities.ShoppingList.filter({ status: 'offen' }),
                base44.entities.ShoppingList.filter({ status: 'bestellt' }),
            ]);
            return [...offen, ...bestellt];
        },
        staleTime: STALE.MEDIUM,
        enabled: permissions.canViewShoppingOrders,
    });

    // Offene Einkaufsliste
    const { data: quickListItems = [] } = useQuery({
        queryKey: ['quick-list-open'],
        queryFn: () => base44.entities.QuickListItem.filter({ date: today, is_completed: false }, '-created_date', 100),
        staleTime: STALE.FAST,
        enabled: permissions.canViewShopping,
    });

    // Offene Auffüllposten — gleiche Quelle wie die Kellerliste (Geschäftstag 05:00–05:00),
    // damit Badge und Liste nie auseinanderlaufen.
    const { data: restockItems = [] } = useQuery({
        queryKey: ['restock-open'],
        queryFn: () => loadOpenRestockItems(300),
        staleTime: STALE.SHORT,
        enabled: permissions.canViewRestock,
    });

    if (permissions.isLoading) return (
        <div className="flex items-center justify-center min-h-[40vh]">
            <div className="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
        </div>
    );

    if (!permissions.canViewWarehouse && !permissions.canViewShopping && !permissions.canViewRestock && !permissions.canViewShoppingOrders) {
        return <PermissionDenied />;
    }

    const lowStockCount = articles.filter(a =>
        a.min_stock > 0 && (a.current_stock ?? 0) < a.min_stock
    ).length;

    const openOrdersCount = orders.length;
    const openQuickListCount = quickListItems.length;
    // Zählt Artikel mit Bedarf > 0 — dieselbe Menge, die die Kellerliste zeigt.
    const openRestockCount = countOpenRestockArticles(restockItems);

    return (
        <div className="max-w-2xl mx-auto px-5 py-4 pb-32 md:pb-8" {...swipeHandlers}>
            <PageHeader
                title="Waren & Lager"
                subtitle="Artikel, Bestellungen, Lagerplätze"
                className="mb-4"
            />

            {/* Tab Navigation */}
            <div className="flex border-b border-border mb-6">
                <button
                    onClick={() => setActiveTab('bereiche')}
                    className={cn(
                        'flex-1 py-2.5 text-center text-sm font-medium border-b-2 transition-all',
                        activeTab === 'bereiche'
                            ? 'border-primary text-primary'
                            : 'border-transparent text-muted-foreground hover:text-foreground'
                    )}
                >
                    Bereiche
                </button>
                {permissions.canViewRestock && (
                    <button
                        onClick={() => setActiveTab('keller')}
                        className={cn(
                            'flex-1 py-2.5 text-center text-sm font-medium border-b-2 transition-all flex items-center justify-center gap-1.5',
                            activeTab === 'keller'
                                ? 'border-primary text-primary'
                                : 'border-transparent text-muted-foreground hover:text-foreground'
                        )}
                    >
                        <PackageCheck className="w-4 h-4" />
                        Keller
                        {openRestockCount > 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-primary/20 text-primary rounded-full">
                                {openRestockCount}
                            </span>
                        )}
                    </button>
                )}
            </div>

            {/* Schnellzugriff Waren & Lager — nur im Bereiche-Tab */}
            {activeTab === 'bereiche' && <WarehouseQuickLinks />}

            {/* ── Bereiche-Tab ── */}
            {activeTab === 'bereiche' && (
                <>
                    {lowStockCount > 0 && (
                        <div className="flex items-center gap-3 p-3 mb-5 rounded-xl border border-status-warn/30 bg-status-warn/5">
                            <AlertTriangle className="w-4 h-4 text-status-warn shrink-0" />
                            <p className="text-sm text-status-warn font-medium">
                                {lowStockCount} Artikel unter Mindestbestand
                            </p>
                            <button
                                onClick={() => navigate(createPageUrl('Articles'))}
                                className="ml-auto text-xs text-status-warn underline underline-offset-2"
                            >
                                Ansehen
                            </button>
                        </div>
                    )}

                    <p className="text-[12px] font-medium text-muted-foreground mb-2 px-1">Tagesgeschäft</p>
                    <div className="space-y-2 mb-6">
                        {permissions.canViewRestock && (
                            <NavCard
                                icon={RefreshCw}
                                label="Auffüllen"
                                description="Offene Positionen unter Mindestbestand · Keller → Theke"
                                onClick={() => setActiveTab('keller')}
                                badge={openRestockCount || undefined}
                                badgeVariant="warning"
                            />
                        )}
                        {permissions.canViewRestock && (
                            <NavCard
                                icon={PackageCheck}
                                label="Rundgang & Erfassung"
                                description="Fächer zählen (IST) · Artikel scannen · Bedarf erzeugen"
                                page="Restock"
                            />
                        )}
                        {permissions.canViewShoppingOrders && (
                            <NavCard
                                icon={ShoppingCart}
                                label="Bestellungen"
                                description="Lieferantenbestellungen · Wareneingang · Archiv"
                                page="Shopping"
                                badge={openOrdersCount || undefined}
                                badgeVariant="default"
                            />
                        )}
                        {permissions.canViewWarehouse && (
                            <NavCard
                                icon={FileScan}
                                label="Lieferschein-Scanner"
                                description="Lieferschein fotografieren · Positionen prüfen · Wareneingang buchen"
                                page="LieferscheinScanner"
                            />
                        )}
                        {permissions.canViewShopping && (
                            <NavCard
                                icon={ShoppingBasket}
                                label="Einkaufsliste"
                                description="Spontane Besorgungen · tagesaktuelle Teamliste"
                                page="QuickList"
                                badge={openQuickListCount || undefined}
                                badgeVariant="default"
                            />
                        )}
                        {permissions.canViewWastage && (
                            <NavCard
                                icon={TrendingDown}
                                label="Schwund"
                                description="Bruch, Verderb, Verlust protokollieren"
                                page="Wastage"
                            />
                        )}
                    </div>

                    <p className="text-[12px] font-medium text-muted-foreground mb-2 px-1">Stammdaten</p>
                    <div className="space-y-2 mb-6">
                        {permissions.canViewWarehouse && (
                            <NavCard
                                icon={Package}
                                label="Artikeldatenbank"
                                description="Artikel, Bestände, Mindestmengen, Einkaufspreise"
                                page="Articles"
                                badge={lowStockCount || undefined}
                                badgeVariant="warning"
                            />
                        )}
                        {permissions.canViewSuppliers && (
                            <NavCard
                                icon={Building2}
                                label="Lieferanten"
                                description="Kontakte, Konditionen, Bestellkontakte"
                                page="Suppliers"
                            />
                        )}
                        {permissions.canViewWarehouse && (
                            <NavCard
                                icon={Layers}
                                label="Lagerplätze"
                                description="Theken & Lager · Fächer · QR-Etiketten drucken"
                                page="Storage"
                            />
                        )}
                        {permissions.canViewInventory && (
                            <NavCard
                                icon={ClipboardCheck}
                                label="Inventur"
                                description="Monatliche Zählung · Bestandskontrolle"
                                page="Inventory"
                            />
                        )}
                        {permissions.isManager && (
                            <NavCard
                                icon={Database}
                                label="Datenqualität"
                                description="Lücken im Artikelstamm: Preise, Kategorien, Lieferanten"
                                page="DataQuality"
                            />
                        )}
                    </div>
                </>
            )}

            {/* ── Keller-Tab ── */}
            {activeTab === 'keller' && (
                <KellerTab
                    badgeCount={openRestockCount}
                    initialMode={searchParams.get('rundgang') === '1' ? 'rundgang' : 'liste'}
                />
            )}
        </div>
    );
}