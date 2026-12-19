/**
 * Buchhaltung Dashboard — fokussiert & schlank
 *
 * Zeigt nur was wirklich wichtig ist:
 *  1. Rohgewinn des Monats (Einnahmen − Ausgaben)
 *  2. Was noch zu tun ist (Alerts)
 *  3. Schnellzugriff auf die 4 Kernbereiche
 */
import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { STALE } from '@/lib/queryUtils';
import { base44 } from '@/api/base44Client';
import { usePermissions } from '@/components/auth/usePermissions';
import PermissionDenied from '@/components/auth/PermissionDenied';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import PageHeader from '@/components/ui/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import CockpitView from '@/components/cockpit/CockpitView';
import SchuldenFahrplanTab from '@/components/accounting/schulden/SchuldenFahrplanTab';
import SteuerberaterTab from '@/components/accounting/steuerberater/SteuerberaterTab';
import LiquiditaetTab from '@/components/accounting/liquiditaet/LiquiditaetTab';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    BookOpen, Receipt, TrendingDown, Download, TrendingUp,
    RefreshCw, AlertTriangle, CheckCircle2, ChevronRight,
    Euro, Banknote, ArrowDownUp, ReceiptText, Ticket, Eye, EyeOff
} from 'lucide-react';
import { format, startOfMonth, endOfMonth, isAfter, subMonths } from 'date-fns';
import { de } from 'date-fns/locale';
import { cn } from '@/lib/utils';

const fmt = n => (n ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ── Hauptseite ────────────────────────────────────────────────────────────────
export default function AccountingDashboard() {
    const permissions = usePermissions();
    const navigate    = useNavigate();
    // Alle Geldbeträge der Übersicht standardmäßig verdeckt — Zustand nur im Speicher,
    // nach Neuladen wieder verdeckt. Ein Auge schaltet alle Beträge gemeinsam.
    const [amountsHidden, setAmountsHidden] = useState(true);
    // Bereich des Moduls: Übersicht (Standard) oder Cockpit — per ?tab=cockpit teilbar
    const [searchParams, setSearchParams] = useSearchParams();
    // „Schulden & Fahrplan" sind sensible Finanzdaten — ausschließlich App-Rolle 'Admin'.
    const canViewSchulden = permissions.isAdmin;
    // Monatsabschluss für den Steuerberater — nur Manager und Admin.
    const canViewSteuerberater = permissions.isManager;
    // Liquiditäts- und Tilgungsplan — nur Manager und Admin.
    const canViewLiquiditaet = permissions.isManager;
    const requestedTab = searchParams.get('tab');
    // Direkt-URL absichern: ohne Berechtigung fällt der Tab auf die Übersicht zurück.
    const tab = requestedTab === 'cockpit'
        ? 'cockpit'
        : (requestedTab === 'schulden' && canViewSchulden
            ? 'schulden'
            : (requestedTab === 'steuerberater' && canViewSteuerberater
                ? 'steuerberater'
                : (requestedTab === 'liquiditaet' && canViewLiquiditaet ? 'liquiditaet' : 'uebersicht')));
    const tabCount = 2 + (canViewSchulden ? 1 : 0) + (canViewSteuerberater ? 1 : 0) + (canViewLiquiditaet ? 1 : 0);
    const tabTriggerClass = tabCount >= 4 ? 'px-1.5 text-xs' : undefined;
    const setTab = (next) => setSearchParams(next === 'uebersicht' ? {} : { tab: next }, { replace: true });
    const now         = new Date();
    const monthStart  = startOfMonth(now);
    const monthEnd    = endOfMonth(now);
    const monthLabel  = format(now, 'MMMM yyyy', { locale: de });
    const thisMonthKey = format(now, 'yyyy-MM');

    // ── Queries ───────────────────────────────────────────────────────────────
    const { data: cashbookEntries = [] } = useQuery({
        queryKey: ['cashbook-entries'],
        queryFn: async () => {
            const from = format(subMonths(now, 1), 'yyyy-MM-dd');
            const all = await base44.entities.CashbookEntry.list('-date', 500);
            return all.filter(e => e.date >= from);
        },
        staleTime: STALE.MEDIUM,
    });

    const { data: receipts = [] } = useQuery({
        queryKey: ['accounting-receipts'],
        queryFn: async () => {
            const from = format(subMonths(now, 1), 'yyyy-MM-dd');
            const all = await base44.entities.AccountingReceipt.list('-receipt_date', 300);
            return all.filter(e => (e.receipt_date || '') >= from);
        },
        staleTime: STALE.MEDIUM,
    });

    const { data: creditorInvoices = [] } = useQuery({
        queryKey: ['creditor-invoices'],
        queryFn: async () => {
            const from = format(subMonths(now, 3), 'yyyy-MM-dd');
            const all = await base44.entities.CreditorInvoice.list('-invoice_date', 300);
            return all.filter(e => (e.invoice_date || '') >= from);
        },
        staleTime: STALE.MEDIUM,
    });

    const { data: dailyRevenues = [] } = useQuery({
        queryKey: ['daily-revenues'],
        queryFn: async () => {
            const from = format(subMonths(now, 1), 'yyyy-MM-dd');
            const all = await base44.entities.DailyRevenue.list('-date', 200);
            return all.filter(e => e.date >= from);
        },
        staleTime: STALE.MEDIUM,
    });

    const { data: liabilities = [] } = useQuery({
        queryKey: ['liabilities'],
        queryFn: () => base44.entities.Liability.list('-due_date'),
        staleTime: STALE.MEDIUM,
    });

    // ── Berechnungen ──────────────────────────────────────────────────────────
    const stats = useMemo(() => {
        // Einnahmen aus Tagesabschlüssen diesen Monat
        const thisMonthRevenues = dailyRevenues.filter(r => r.date?.startsWith(thisMonthKey));
        const totalRevenue = thisMonthRevenues.reduce((s, r) => s + (r.revenue || 0), 0);

        // Ausgaben aus Kassenbuch diesen Monat
        const thisMonthCashbook = cashbookEntries.filter(e => e.date?.startsWith(thisMonthKey));
        const totalExpenses = thisMonthCashbook
            .filter(e => e.entry_type === 'Ausgabe')
            .reduce((s, e) => s + (e.amount || 0), 0);

        const rohgewinn = totalRevenue - totalExpenses;

        // Belege ohne Bild oder ohne Betrag
        const openReceipts = receipts.filter(r =>
            r.receipt_date?.startsWith(thisMonthKey) && (!r.amount_gross || r.amount_gross === 0)
        ).length;

        // Überfällige Kreditoren
        const overdueCreditors = creditorInvoices.filter(i =>
            i.payment_status === 'überfällig' ||
            (i.payment_status === 'offen' && i.due_date && isAfter(now, new Date(i.due_date)))
        );

        // Offene Verbindlichkeiten
        const overdueLiabilities = liabilities.filter(l =>
            l.status !== 'bezahlt' && l.due_date && isAfter(now, new Date(l.due_date))
        );

        // Z-Abschlüsse noch nicht ins Kassenbuch übertragen
        const transferredDates = new Set(
            thisMonthCashbook.filter(e => e.source === 'z_abschlag').map(e => e.date)
        );
        const missingTransfers = thisMonthRevenues.filter(r => !transferredDates.has(r.date)).length;

        return {
            totalRevenue, totalExpenses, rohgewinn,
            openReceipts,
            overdueCreditors: overdueCreditors.length,
            overdueCreditorAmount: overdueCreditors.reduce((s, i) => s + ((i.amount_gross || 0) - (i.paid_amount || 0)), 0),
            overdueLiabilities: overdueLiabilities.length,
            missingTransfers,
            tagesabschluesse: thisMonthRevenues.length,
        };
    }, [cashbookEntries, receipts, creditorInvoices, dailyRevenues, liabilities, thisMonthKey]);

    // ── Alerts zusammenbauen ──────────────────────────────────────────────────
    const alerts = useMemo(() => {
        const list = [];
        if (stats.missingTransfers > 0)
            list.push({
                type: 'warn',
                label: `${stats.missingTransfers} Tagesabschluss${stats.missingTransfers > 1 ? 'läge' : ''} noch nicht ins Kassenbuch übertragen`,
                href: '/DailyAnalysis',
            });
        if (stats.openReceipts > 0)
            list.push({
                type: 'warn',
                label: `${stats.openReceipts} Beleg${stats.openReceipts > 1 ? 'e' : ''} ohne Betrag`,
                href: '/AccountingReceipts',
            });
        if (stats.overdueCreditors > 0)
            list.push({
                type: 'error',
                label: `${stats.overdueCreditors} überfällige Kreditorenrechnung${stats.overdueCreditors > 1 ? 'en' : ''}`,
                amount: stats.overdueCreditorAmount,
                href: '/AccountingPayables',
            });
        if (stats.overdueLiabilities > 0)
            list.push({
                type: 'error',
                label: `${stats.overdueLiabilities} überfällige Verbindlichkeit${stats.overdueLiabilities > 1 ? 'en' : ''}`,
                href: '/AccountingPayables',
            });
        return list;
    }, [stats]);

    if (!permissions.canViewAccounting) {
        return <PermissionDenied message="Kein Zugriff auf das Buchhaltungsmodul." />;
    }

    // ── Schnellzugriff ────────────────────────────────────────────────────────
    const QUICK_LINKS = [
        { label: 'Belege',          icon: Receipt,      href: '/AccountingReceipts',   color: 'text-primary',   bg: 'bg-primary/10'   },
        { label: 'Kassenbuch',      icon: BookOpen,     href: '/AccountingCashbook',   color: 'text-status-warn',  bg: 'bg-status-warn/10'  },
        { label: 'Offene Posten',   icon: TrendingDown, href: '/AccountingPayables',   color: 'text-status-danger',    bg: 'bg-status-danger/10'    },
        { label: 'Export',          icon: Download,     href: '/AccountingExport',     color: 'text-primary', bg: 'bg-primary/10' },
        { label: 'Fixkosten',       icon: Euro,         href: '/AccountingFixedCosts', color: 'text-primary', bg: 'bg-primary/10' },
        { label: 'Bankkonten',      icon: Banknote,     href: '/AccountingBank',       color: 'text-primary', bg: 'bg-primary/10' },
        { label: 'Außenaufträge',   icon: Receipt,      href: '/ExternalBusiness',     color: 'text-primary', bg: 'bg-primary/10' },
        { label: 'Verkaufsanalyse', icon: TrendingUp,   href: '/SalesAnalysis',        color: 'text-primary', bg: 'bg-primary/10', sub: 'Umsatz, Artikel, Zeiträume' },
    ];

    return (
        <div className="min-h-screen bg-background pb-24 md:pb-8">
            <div className={cn('mx-auto px-5 py-5 space-y-3', tab === 'uebersicht' ? 'max-w-lg' : 'max-w-lg md:max-w-3xl')}>

                {/* ── Header ──────────────────────────────────────────────── */}
                <PageHeader
                    title="Buchhaltung"
                    subtitle={monthLabel}
                    action={
                        <Link to="/AccountingExport">
                            <Button size="sm" className="gap-1.5">
                                <Download className="w-4 h-4" />
                                DATEV Export
                            </Button>
                        </Link>
                    }
                />

                {/* ── Bereiche des Moduls: Übersicht · Cockpit ─────────────── */}
                <Tabs value={tab} onValueChange={setTab}>
                    <TabsList className={cn(
                        'grid w-full',
                        tabCount >= 5 ? 'grid-cols-5' : tabCount === 4 ? 'grid-cols-4' : tabCount === 3 ? 'grid-cols-3' : 'grid-cols-2'
                    )}>
                        <TabsTrigger value="uebersicht" className={tabTriggerClass}>Übersicht</TabsTrigger>
                        <TabsTrigger value="cockpit" className={tabTriggerClass}>Cockpit</TabsTrigger>
                        {canViewSchulden && (
                            <TabsTrigger value="schulden" className={tabTriggerClass}>Schulden &amp; Fahrplan</TabsTrigger>
                        )}
                        {canViewSteuerberater && (
                            <TabsTrigger value="steuerberater" className={tabTriggerClass}>Steuerberater</TabsTrigger>
                        )}
                        {canViewLiquiditaet && (
                            <TabsTrigger value="liquiditaet" className={tabTriggerClass}>Liquidität</TabsTrigger>
                        )}
                    </TabsList>

                    <TabsContent value="uebersicht" className="mt-5 space-y-5">

                {/* ── Rohgewinn — die wichtigste Zahl ─────────────────────── */}
                <Card className={cn(
                    'p-5 border-2 transition-all',
                    stats.rohgewinn >= 0
                        ? 'bg-status-ok/5 border-status-ok/30'
                        : 'bg-status-danger/5 border-status-danger/30'
                )}>
                    <div className="flex items-start justify-between gap-2 mb-1">
                        <p className="text-[12px] font-medium text-muted-foreground">
                            Rohgewinn {monthLabel}
                        </p>
                        <button
                            type="button"
                            onClick={() => setAmountsHidden(v => !v)}
                            aria-label={amountsHidden ? 'Beträge anzeigen' : 'Beträge verbergen'}
                            title={amountsHidden ? 'Beträge anzeigen' : 'Beträge verbergen'}
                            className="shrink-0 rounded-md p-1 -mt-1 -mr-1 text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors"
                        >
                            {amountsHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                        </button>
                    </div>
                    <p className={cn(
                        'text-4xl font-bold tabular-nums tracking-tight',
                        stats.rohgewinn >= 0 ? 'text-status-ok' : 'text-status-danger'
                    )}>
                        {amountsHidden ? '•••• €' : `${stats.rohgewinn >= 0 ? '+' : ''}${fmt(stats.rohgewinn)} €`}
                    </p>
                    <div className="flex items-center gap-4 mt-3 pt-3 border-t border-border/40">
                        <div className="flex items-center gap-1.5">
                            <div className="w-2 h-2 rounded-full bg-status-ok/70" />
                            <span className="text-xs text-muted-foreground">
                                Einnahmen <span className="font-semibold text-foreground tabular-nums">{amountsHidden ? '•••• €' : `${fmt(stats.totalRevenue)} €`}</span>
                            </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <div className="w-2 h-2 rounded-full bg-status-danger/70" />
                            <span className="text-xs text-muted-foreground">
                                Ausgaben <span className="font-semibold text-foreground tabular-nums">{amountsHidden ? '•••• €' : `${fmt(stats.totalExpenses)} €`}</span>
                            </span>
                        </div>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-2">
                        Basiert auf {stats.tagesabschluesse} Tagesabschlüssen + Kassenbuch-Ausgaben
                    </p>
                </Card>

                {/* ── Alerts — nur wenn nötig ──────────────────────────────── */}
                {alerts.length > 0 ? (
                    <div className="space-y-2">
                        {alerts.map((a, i) => (
                            <Link key={i} to={a.href}>
                                <div className={cn(
                                    'flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-all hover:opacity-80',
                                    a.type === 'error'
                                        ? 'bg-status-danger/8 border-status-danger/25 text-status-danger'
                                        : 'bg-status-warn/8 border-status-warn/25 text-status-warn'
                                )}>
                                    <AlertTriangle className="w-4 h-4 shrink-0" />
                                    <p className="text-xs font-semibold flex-1">
                                        {a.label}
                                        {a.amount != null && (
                                            <> · <span className="tabular-nums">{amountsHidden ? '•••• €' : `${fmt(a.amount)} €`}</span></>
                                        )}
                                    </p>
                                    <ChevronRight className="w-4 h-4 shrink-0 opacity-60" />
                                </div>
                            </Link>
                        ))}
                    </div>
                ) : (
                    <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-status-ok/8 border border-status-ok/20 text-status-ok">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <p className="text-xs font-semibold">Alles erledigt — keine offenen Punkte</p>
                    </div>
                )}

                {/* ── Schnellzugriff ───────────────────────────────────────── */}
                <div>
                    <p className="text-[13.5px] font-medium text-foreground tracking-tight mb-2.5 px-0.5">
                        Schnellzugriff
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                        {QUICK_LINKS.map(item => (
                            <Link key={item.href} to={item.href}>
                                <Card className="flex items-center gap-3 p-4 bg-card border-border hover:border-border/80 hover:bg-accent/20 active:scale-[0.98] transition-all cursor-pointer group">
                                    <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', item.bg)}>
                                        <item.icon className={cn('w-4.5 h-4.5', item.color)} />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-semibold text-foreground">{item.label}</p>
                                        {item.sub && (
                                            <p className="text-[11px] text-muted-foreground truncate">{item.sub}</p>
                                        )}
                                    </div>
                                    <ChevronRight className="w-4 h-4 text-muted-foreground/40 group-hover:text-muted-foreground/70 transition-colors shrink-0" />
                                </Card>
                            </Link>
                        ))}
                    </div>
                </div>

                {/* ── Weitere Bereiche — kompakt ───────────────────────────── */}
                <div className="space-y-1">
                    {[
                        { label: 'Außenaufträge',     icon: ReceiptText, href: '/ExternalBusiness',        color: 'text-primary' },
                        { label: 'Fixkosten',         icon: RefreshCw,   href: '/AccountingFixedCosts',    color: 'text-status-warn' },
                        { label: 'Tagesabschluss',    icon: ArrowDownUp, href: '/DailyAnalysis',           color: 'text-primary'   },
                        { label: 'Umsatz-Historie', icon: TrendingUp, href: '/RevenueHistory', color: 'text-status-ok' },
                        { label: 'Gutscheine',      icon: Ticket,      href: '/Vouchers',         color: 'text-status-warn'   },
                    ].map(item => (
                        <Link key={item.href} to={item.href}>
                            <div className="flex items-center gap-3 px-3.5 py-3 rounded-xl border border-border/40 bg-card hover:border-border hover:bg-accent/10 transition-all cursor-pointer group">
                                <item.icon className={cn('w-4 h-4 shrink-0', item.color)} />
                                <span className="text-sm text-foreground flex-1">{item.label}</span>
                                <ChevronRight className="w-4 h-4 text-muted-foreground/30 group-hover:text-muted-foreground/60 transition-colors" />
                            </div>
                        </Link>
                    ))}
                </div>

                    </TabsContent>

                    <TabsContent value="cockpit" className="mt-5">
                        <CockpitView />
                    </TabsContent>

                    {canViewSchulden && (
                        <TabsContent value="schulden" className="mt-5">
                            <SchuldenFahrplanTab />
                        </TabsContent>
                    )}

                    {canViewSteuerberater && (
                        <TabsContent value="steuerberater" className="mt-5">
                            <SteuerberaterTab />
                        </TabsContent>
                    )}

                    {canViewLiquiditaet && (
                        <TabsContent value="liquiditaet" className="mt-5">
                            <LiquiditaetTab />
                        </TabsContent>
                    )}
                </Tabs>

            </div>
        </div>
    );
}