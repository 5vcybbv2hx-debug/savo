import React, { useState, useMemo, useEffect } from "react";
import { createPageUrl } from '@/utils';
import { base44 } from "@/api/base44Client";
import { sanitizeCsvCell } from '@/lib/csvSafe';
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { STALE } from '@/lib/queryUtils';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
    Plus, Wine, Search, Eye, EyeOff, Link2,
    ExternalLink, Copy, Share2, Info, BookOpen,
    MoreVertical, Printer, ChevronDown, AlertTriangle,
    QrCode, Check, Download, Calculator
} from "lucide-react";
import { ALLERGENS, ADDITIVES } from '../components/menu/AllergenSelector';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import MenuItemModal from "../components/menu/MenuItemModal";
import MenuItemDetailDialog from "../components/menu/MenuItemDetailDialog";
import { usePermissions } from "../components/auth/usePermissions";
import PermissionDenied from "../components/auth/PermissionDenied";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import QRCodeGenerator from "@/components/qr/QRCodeGenerator";
import WeeklySpecialGenerator from "../components/menu/WeeklySpecialGenerator";
import { getGuestMenuLink, copyToClipboard, shareLink, MENU_URL } from '@/lib/guestLinks';
import { cn } from "@/lib/utils";
import { ListSkeleton } from '@/components/ui/StateDisplay';

export default function DrinkMenuPage() {
    const permissions = usePermissions();
    const [showMenuQR, setShowMenuQR] = useState(false);
    const [menuQRCopied, setMenuQRCopied] = useState(false);
    const queryClient = useQueryClient();

    const [selectedItem,    setSelectedItem]    = useState(null);
    const [showModal,       setShowModal]       = useState(false);
    const [searchTerm,      setSearchTerm]      = useState("");
    const [selectedCategory, setSelectedCategory] = useState("all");
    const [qrCodeOpen,      setQrCodeOpen]      = useState(false);
    const [qrCodeItem,      setQrCodeItem]      = useState(null);
    const [guestLinkCopied, setGuestLinkCopied] = useState(false);
    const [specialsOpen,    setSpecialsOpen]    = useState(false);
    const [detailItem,      setDetailItem]      = useState(null);   // Lesemodus: reine Detailansicht

    const { data: items = [], isLoading } = useQuery({
        queryKey: ['menu-items'],
        queryFn: () => base44.entities.MenuItem.list('-category', 1000),
        staleTime: STALE.MEDIUM,
    });

    const { data: articles = [] } = useQuery({
        queryKey: ['articles'],
        queryFn: () => base44.entities.Article.list('name', 200),
        staleTime: STALE.SLOW,
    });

    const toggleAvailabilityMutation = useMutation({
        mutationFn: ({ id, is_available }) =>
            base44.entities.MenuItem.update(id, { is_available }),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['menu-items'] }),
    });

    // ── URL-Parameter: Rezept-Vorlage für neues MenuItem ──────────────────────
    const urlParams = new URLSearchParams(window.location.search);
    const recipeIdFromUrl = urlParams.get('recipe');
    const variantFromUrl  = urlParams.get('variant');

    const { data: recipeFromUrl } = useQuery({
        queryKey: ['recipe-from-url', recipeIdFromUrl],
        queryFn: () => base44.entities.Recipe.get(recipeIdFromUrl),
        enabled: !!recipeIdFromUrl,
        staleTime: 0,
    });

    useEffect(() => {
        // Rezept-Vorlage öffnet den Bearbeiten-Dialog — nur für Manager/Admin
        if (!permissions.isManager && !permissions.isAdmin) return;
        if (recipeIdFromUrl && recipeFromUrl) {
            const variantName = variantFromUrl || null;
            setSelectedItem({
                name: variantName ? `${recipeFromUrl.name} – ${variantName}` : recipeFromUrl.name,
                category: recipeFromUrl.category || 'Cocktails',
                subcategory: '', description: '', price: '', size: '', purchase_price: '',
                use_recipe_calculation: true,
                linked_recipe_id: recipeFromUrl.id,
                linked_variant_name: variantName,
                is_available: true, is_seasonal: false, is_special: false,
                order_position: '', allergens_list: [], additives: [],
                alcohol_content: '', image_url: '', linked_article_ids: [],
            });
            setShowModal(true);
            // URL-Parameter entfernen, damit Modal nicht bei Reload erneut öffnet
            window.history.replaceState({}, '', window.location.pathname);
        }
    }, [recipeIdFromUrl, recipeFromUrl, variantFromUrl, permissions.isManager, permissions.isAdmin]);

    if (permissions.isLoading || isLoading) return (
        <div className="min-h-screen bg-background p-4 space-y-4">
            <ListSkeleton count={1} height="h-10" />
            <ListSkeleton count={2} height="h-8" />
            <ListSkeleton count={6} height="h-20" />
        </div>
    );

    // Lesen: jeder mit dem Recht canViewDrinkMenu · Bearbeiten: nur Manager/Admin
    const canEdit = permissions.isManager || permissions.isAdmin;
    if (!canEdit && permissions.canViewDrinkMenu !== true) {
        return <PermissionDenied message="Keine Berechtigung für die Getränkekarte" />;
    }

    // Kategorien aus den Daten
    const categories = ["all", ...new Set(items.map(i => i.category).filter(Boolean))];

    const filteredItems = items.filter(item =>
        (selectedCategory === "all" || item.category === selectedCategory) &&
        (searchTerm === "" ||
            item.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
            item.description?.toLowerCase().includes(searchTerm.toLowerCase()))
    );

    const groupedByCategory = filteredItems.reduce((acc, item) => {
        const cat = item.category || 'Sonstiges';
        if (!acc[cat]) acc[cat] = [];
        acc[cat].push(item);
        return acc;
    }, {});

    const getArticleLowStock = (articleId) => {
        if (!articleId) return false;
        const article = articles.find(a => a.id === articleId);
        return article &&
            article.current_quantity !== undefined &&
            article.min_quantity !== undefined &&
            article.current_quantity < article.min_quantity;
    };

    const openEdit = (item) => { setSelectedItem(item); setShowModal(true); };
    const openNew  = ()     => { setSelectedItem(null); setShowModal(true); };

    // Flache Liste in der auf dem Bildschirm sichtbaren Reihenfolge (Kategorie-Gruppen,
    // innerhalb per order_position sortiert) — Basis für Weiterblättern im MenuItemModal.
    const flatVisibleItems = Object.values(groupedByCategory).flatMap(catItems =>
        [...catItems].sort((a, b) => (a.order_position || 999) - (b.order_position || 999))
    );

    const handleNavigateMenuItem = (direction) => {
        if (!selectedItem?.id) return;
        const idx = flatVisibleItems.findIndex(i => i.id === selectedItem.id);
        if (idx === -1) return;
        const nextIdx = direction === 'next' ? idx + 1 : idx - 1;
        if (nextIdx < 0 || nextIdx >= flatVisibleItems.length) return;
        setSelectedItem(flatVisibleItems[nextIdx]);
    };

    const menuItemNavPosition = (() => {
        if (!selectedItem?.id) return null;
        const idx = flatVisibleItems.findIndex(i => i.id === selectedItem.id);
        if (idx === -1) return null;
        return { index: idx, total: flatVisibleItems.length, hasPrev: idx > 0, hasNext: idx < flatVisibleItems.length - 1 };
    })();

    // Verwendete Allergene + Zusatzstoffe für Legende
    const usedAllergens = [...new Set(filteredItems.flatMap(i => i.allergens_list || []))];
    const usedAdditives = [...new Set(filteredItems.flatMap(i => i.additives || []))];

    // ── CSV Export der gefilterten Karte ────────────────────────────────────
    const exportCSV = () => {
        const headers = ['Kategorie', 'Name', 'Beschreibung', 'Preis', 'Größe', 'Alkoholgehalt (%)', 'Allergene', 'Zusatzstoffe', 'Verfügbar', 'Saisonal', 'Special'];
        const escapeCSV = (val) => {
            if (val == null) return '';
            // Neutralisiert führende Formelzeichen (=, +, -, @) gegen CSV-Injection.
            const s = sanitizeCsvCell(String(val));
            if (s.includes(',') || s.includes('"') || s.includes('\n')) {
                return '"' + s.replace(/"/g, '""') + '"';
            }
            return s;
        };
        const rows = filteredItems.map(item => [
            escapeCSV(item.category || 'Sonstiges'),
            escapeCSV(item.name),
            escapeCSV(item.description),
            escapeCSV(item.price),
            escapeCSV(item.size),
            escapeCSV(item.alcohol_content),
            escapeCSV((item.allergens_list || []).join('; ')),
            escapeCSV((item.additives || []).join('; ')),
            escapeCSV(item.is_available === false ? 'Nein' : 'Ja'),
            escapeCSV(item.is_seasonal ? 'Ja' : 'Nein'),
            escapeCSV(item.is_special ? 'Ja' : 'Nein'),
        ]);
        const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
        const bom = '\uFEFF';
        const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `getraenkekarte-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="min-h-screen bg-background pb-24 md:pb-8 print:p-0">
            <div className="max-w-3xl mx-auto px-5 py-4 sm:py-6 space-y-3 print:space-y-2">

                {/* ── Header ──────────────────────────────────────────────── */}
                <div className="flex items-center justify-between print:hidden">
                    <div>
                        <h1 className="page-title">Getränkekarte</h1>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            {items.filter(i => i.is_available !== false).length} verfügbar · {items.length} gesamt
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        {/* ··· Mehr-Menü — Sekundäraktionen; Manager-Aktionen nur mit canEdit */}
                        {(canEdit || permissions.canViewDrinkMenu) && (
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="outline" size="icon" className="h-9 w-9">
                                        <MoreVertical className="w-4 h-4" />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-52">
                                    {/* Gast-Link + QR */}
                                    <DropdownMenuItem onClick={() => setShowMenuQR(true)}>
                                        <QrCode className="w-4 h-4 mr-2" />
                                        Gäste-Link / QR-Code
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={async () => {
                                        await copyToClipboard(getGuestMenuLink());
                                        setGuestLinkCopied(true);
                                        setTimeout(() => setGuestLinkCopied(false), 2000);
                                    }}>
                                        <Copy className="w-4 h-4 mr-2" />
                                        {guestLinkCopied ? 'Kopiert ✓' : 'Link kopieren'}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => shareLink(getGuestMenuLink(), 'Getränkekarte')}>
                                        <Share2 className="w-4 h-4 mr-2" />
                                        Link teilen
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    {/* CSV Export — gefilterte Karte */}
                                    <DropdownMenuItem onClick={exportCSV} disabled={filteredItems.length === 0}>
                                        <Download className="w-4 h-4 mr-2" />
                                        CSV exportieren
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => { const s=document.createElement('style'); s.id='__pf__'; s.textContent='@media print{@page{size:A4 portrait;margin:10mm}}'; document.head.appendChild(s); window.print(); setTimeout(()=>{const e=document.getElementById('__pf__');if(e)e.remove();},3000); }}>
                                        <Printer className="w-4 h-4 mr-2" />
                                        Drucken
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    {canEdit && (
                                        <DropdownMenuItem asChild>
                                            <a href="/MenuReview" className="flex items-center gap-2 cursor-pointer">
                                                <Eye className="w-4 h-4" />
                                                Karte-Review
                                            </a>
                                        </DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem asChild>
                                        <a href="/Recipes" className="flex items-center gap-2 cursor-pointer">
                                            <BookOpen className="w-4 h-4" />
                                            Rezepte
                                        </a>
                                    </DropdownMenuItem>
                                    {canEdit && permissions.canViewPriceCalculator && (
                                        <DropdownMenuItem asChild>
                                            <a href="/PriceCalculator" className="flex items-center gap-2 cursor-pointer">
                                                <Calculator className="w-4 h-4" />
                                                Schnellkalkulation
                                            </a>
                                        </DropdownMenuItem>
                                    )}
                                    {permissions.isAdmin && (
                                        <DropdownMenuItem onClick={() => setSpecialsOpen(true)}>
                                            <Wine className="w-4 h-4 mr-2" />
                                            Weekly Specials
                                        </DropdownMenuItem>
                                    )}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        )}

                        {/* EINE primäre Aktion: Getränk hinzufügen */}
                        {canEdit && (
                            <Button size="sm" onClick={openNew}
                                className="h-9 bg-status-warn/70 hover:bg-status-warn/70 text-white gap-1.5">
                                <Plus className="w-4 h-4" />
                                <span className="hidden sm:inline">Getränk</span>
                                <span className="sm:hidden">Neu</span>
                            </Button>
                        )}
                    </div>
                </div>

                {/* ── Kategorie-Chips ──────────────────────────────────────── */}
                <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-hide print:hidden">
                    {categories.map(cat => (
                        <button key={cat} onClick={() => setSelectedCategory(cat)}
                            className={cn(
                                'shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all',
                                selectedCategory === cat
                                    ? 'bg-status-warn/70 border-status-warn/70 text-white'
                                    : 'border-border text-muted-foreground bg-card hover:text-foreground'
                            )}>
                            {cat === "all" ? "Alle" : cat}
                            {cat !== "all" && (
                                <span className={cn('ml-1.5 text-[10px]',
                                    selectedCategory === cat ? 'opacity-75' : 'opacity-50')}>
                                    {items.filter(i => i.category === cat).length}
                                </span>
                            )}
                        </button>
                    ))}
                </div>

                {/* ── Suche ────────────────────────────────────────────────── */}
                <div className="relative print:hidden">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                        placeholder="Getränk suchen…"
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        className="pl-9 h-10"
                    />
                </div>

                {/* ── Empty State ───────────────────────────────────────────── */}
                {filteredItems.length === 0 && (
                    <div className="text-center py-16">
                        <Wine className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-30" />
                        <p className="font-semibold text-foreground mb-1">
                            {searchTerm ? 'Keine Treffer' : 'Noch keine Getränke'}
                        </p>
                        <p className="text-sm text-muted-foreground mb-4">
                            {searchTerm
                                ? `Keine Ergebnisse für „${searchTerm}"`
                                : 'Füge dein erstes Getränk hinzu.'}
                        </p>
                        {canEdit && !searchTerm && (
                            <Button size="sm" onClick={openNew}
                                className="bg-status-warn/70 hover:bg-status-warn/70 text-white">
                                <Plus className="w-4 h-4 mr-1.5" />Neues Getränk
                            </Button>
                        )}
                    </div>
                )}

                {/* ── Getränke-Liste ────────────────────────────────────────── */}
                {filteredItems.length > 0 && (
                    <div className="space-y-6 print:space-y-3">
                        {Object.entries(groupedByCategory).map(([category, categoryItems]) => (
                            <div key={category}>
                                {/* Kategorie-Header */}
                                <div className="flex items-center gap-3 mb-2.5">
                                    <h2 className="text-[13.5px] font-medium text-foreground tracking-tight">
                                        {category}
                                    </h2>
                                    <div className="flex-1 h-px bg-border/50" />
                                    <span className="text-[10px] text-muted-foreground">
                                        {categoryItems.length}
                                    </span>
                                </div>

                                {/* Karten — 1 Spalte Mobile, 2 Spalten Desktop */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 print:grid-cols-2 print:gap-1.5">
                                    {categoryItems
                                        .sort((a, b) => (a.order_position || 999) - (b.order_position || 999))
                                        .map(item => {
                                            const isLowStock = item.linked_article_id
                                                ? getArticleLowStock(item.linked_article_id)
                                                : false;
                                            const isUnavailable = item.is_available === false;

                                            return (
                                                <div key={item.id}
                                                    className={cn(
                                                        'group relative rounded-xl border bg-card p-3.5 transition-all print:page-break-inside-avoid',
                                                        isUnavailable
                                                            ? 'opacity-50 border-border/40'
                                                            : 'border-border/60 hover:border-border cursor-pointer',
                                                        !canEdit && 'cursor-pointer'
                                                    )}
                                                    onClick={() => {
                                                        // Lesemodus: nur Details anzeigen — keine Schreibaktion
                                                        if (!canEdit) { setDetailItem(item); return; }
                                                        if (!isUnavailable) openEdit(item);
                                                    }}
                                                >
                                                    {/* Top-Zeile: Name + Preis + Menü */}
                                                    <div className="flex items-start justify-between gap-2 mb-1">
                                                        <p className="font-semibold text-sm text-foreground leading-snug flex-1">
                                                            {item.name}
                                                        </p>
                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            {item.price != null && (
                                                                <span className="text-sm font-bold text-status-warn whitespace-nowrap">
                                                                    {parseFloat(item.price).toFixed(2)} €
                                                                </span>
                                                            )}
                                                            {canEdit && (
                                                                <DropdownMenu>
                                                                    <DropdownMenuTrigger asChild
                                                                        onClick={e => e.stopPropagation()}>
                                                                        <Button variant="ghost" size="icon"
                                                                            className="h-7 w-7 opacity-100 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 transition-opacity print:hidden">
                                                                            <MoreVertical className="w-3.5 h-3.5" />
                                                                        </Button>
                                                                    </DropdownMenuTrigger>
                                                                    <DropdownMenuContent align="end" className="w-44">
                                                                        <DropdownMenuItem onClick={e => { e.stopPropagation(); openEdit(item); }}>
                                                                            Bearbeiten
                                                                        </DropdownMenuItem>
                                                                        <DropdownMenuItem
                                                                            onClick={e => {
                                                                                e.stopPropagation();
                                                                                toggleAvailabilityMutation.mutate({
                                                                                    id: item.id,
                                                                                    is_available: !item.is_available
                                                                                });
                                                                            }}>
                                                                            {item.is_available !== false ? (
                                                                                <><EyeOff className="w-3.5 h-3.5 mr-2" />Deaktivieren</>
                                                                            ) : (
                                                                                <><Eye className="w-3.5 h-3.5 mr-2" />Aktivieren</>
                                                                            )}
                                                                        </DropdownMenuItem>
                                                                        <DropdownMenuSeparator />
                                                                        <DropdownMenuItem onClick={e => {
                                                                            e.stopPropagation();
                                                                            setQrCodeItem(item);
                                                                            setQrCodeOpen(true);
                                                                        }}>
                                                                            QR-Code
                                                                        </DropdownMenuItem>
                                                                    </DropdownMenuContent>
                                                                </DropdownMenu>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Beschreibung */}
                                                    {item.description && (
                                                        <p className="text-xs text-muted-foreground leading-relaxed mb-2 line-clamp-2">
                                                            {item.description}
                                                        </p>
                                                    )}

                                                    {/* Badges — leise, nur Status/Größe. Allergene/Zusatzstoffe nur im Detail-Modal */}
                                                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                                        {/* Größe / Volumen */}
                                                        {item.size && (
                                                            <span className="text-[10px] text-muted-foreground/70">
                                                                {item.size}
                                                            </span>
                                                        )}

                                                        {/* Status-Badges */}
                                                        {isUnavailable && (
                                                            <span className="text-[10px] text-muted-foreground/70">
                                                                nicht verfügbar
                                                            </span>
                                                        )}
                                                        {item.is_seasonal && (
                                                            <span className="text-[10px] text-status-ok/80">
                                                                saisonal
                                                            </span>
                                                        )}
                                                        {item.is_special && (
                                                            <span className="text-[10px] text-status-warn/80">
                                                                special
                                                            </span>
                                                        )}

                                                        {/* Low-Stock Warnung */}
                                                        {isLowStock && (
                                                            <span className="text-[10px] text-status-warn flex items-center gap-0.5">
                                                                <AlertTriangle className="w-3 h-3" />
                                                                niedrig
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* ── Allergen-Legende ─────────────────────────────────────── */}
                {(usedAllergens.length > 0 || usedAdditives.length > 0) && (
                    <div className="border border-border/50 rounded-xl p-4 mt-2 print:mt-4">
                        <div className="flex items-center gap-2 mb-3">
                            <Info className="w-3.5 h-3.5 text-muted-foreground" />
                            <span className="text-[12px] font-medium text-muted-foreground">Legende</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {usedAllergens.length > 0 && (
                                <div>
                                    <p className="text-[10px] font-bold text-status-danger uppercase tracking-wide mb-1.5">Allergene</p>
                                    <div className="space-y-0.5">
                                        {usedAllergens.map((a, i) => (
                                            <p key={a} className="text-xs text-muted-foreground">
                                                <span className="text-status-danger font-mono font-bold mr-1.5">
                                                    {String.fromCharCode(65 + i)}
                                                </span>
                                                {a}
                                            </p>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {usedAdditives.length > 0 && (
                                <div>
                                    <p className="text-[10px] font-bold text-primary uppercase tracking-wide mb-1.5">Zusatzstoffe</p>
                                    <div className="space-y-0.5">
                                        {usedAdditives.map((d, i) => (
                                            <p key={d} className="text-xs text-muted-foreground">
                                                <span className="text-primary font-mono font-bold mr-1.5">{i + 1}</span>
                                                {d}
                                            </p>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                        <p className="text-[10px] text-muted-foreground/50 mt-3 italic">
                            Alle Angaben ohne Gewähr. Bei Allergien bitte Personal ansprechen.
                        </p>
                    </div>
                )}
            </div>

            {/* ── Modals ───────────────────────────────────────────────────── */}
            {showModal && (
                <MenuItemModal
                    item={selectedItem}
                    open={showModal}
                    onClose={() => { setShowModal(false); setSelectedItem(null); }}
                    onNavigate={handleNavigateMenuItem}
                    navPosition={menuItemNavPosition}
                />
            )}

            {/* Lesemodus: Detailansicht ohne Schreibaktionen */}
            <MenuItemDetailDialog
                item={detailItem}
                open={!!detailItem}
                onClose={() => setDetailItem(null)}
            />

            {/* QR-Code Modal */}
            <Dialog open={qrCodeOpen} onOpenChange={setQrCodeOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>QR-Code: {qrCodeItem?.name}</DialogTitle>
                    </DialogHeader>
                    {qrCodeItem && (
                        <QRCodeGenerator
                            itemId={qrCodeItem.id}
                            itemName={qrCodeItem.name}
                            type="menuitem"
                        />
                    )}
                </DialogContent>
            </Dialog>

            {/* Weekly Specials Modal */}
            <Dialog open={specialsOpen} onOpenChange={setSpecialsOpen}>
                <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Weekly Specials</DialogTitle>
                    </DialogHeader>
                    <WeeklySpecialGenerator menuItems={items} />
                </DialogContent>
            </Dialog>

            {/* Print Styles */}
            <style>{`
                @media print {
                    body { background: white; }
                    .print\\:hidden { display: none !important; }
                    .print\\:page-break-inside-avoid { page-break-inside: avoid; }
                    .print\\:grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                    .print\\:gap-1\\.5 { gap: 0.375rem; }
                    .print\\:space-y-3 > * + * { margin-top: 0.75rem; }
                    .print\\:mt-4 { margin-top: 1rem; }
                    .print\\:p-0 { padding: 0; }
                    .print\\:space-y-2 > * + * { margin-top: 0.5rem; }
                }
            `}</style>

            {/* QR-Code Dialog Getränkekarte */}
            <Dialog open={showMenuQR} onOpenChange={setShowMenuQR}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <QrCode className="w-4 h-4 text-status-warn" />
                            Gäste-Link · Getränkekarte
                        </DialogTitle>
                    </DialogHeader>
                    <div className="flex flex-col items-center gap-4 pt-2">
                        <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
                            <img
                                src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(MENU_URL)}&bgcolor=ffffff&color=111827&margin=2`}
                                alt="QR-Code"
                                width={220}
                                height={220}
                                className="rounded-lg block"
                            />
                        </div>
                        <p className="text-xs text-muted-foreground text-center leading-relaxed">
                            Gäste scannen diesen Code mit der Kamera-App<br/>
                            und sehen die Getränkekarte sofort im Browser.
                        </p>
                        <div className="w-full flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
                            <span className="text-[11px] text-muted-foreground truncate flex-1 font-mono">{MENU_URL}</span>
                            <button
                                onClick={async () => { await copyToClipboard(MENU_URL); setMenuQRCopied(true); setTimeout(() => setMenuQRCopied(false), 2000); }}
                                className="shrink-0 p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                                title="Link kopieren"
                            >
                                {menuQRCopied ? <Check className="w-3.5 h-3.5 text-status-ok" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                            <a href={MENU_URL} target="_blank" rel="noopener noreferrer"
                                className="shrink-0 p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                                title="Im Browser öffnen">
                                <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}