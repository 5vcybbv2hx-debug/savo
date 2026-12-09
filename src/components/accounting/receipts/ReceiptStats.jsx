import React, { useMemo } from 'react';
import { format, subDays } from 'date-fns';
import { de } from 'date-fns/locale';
import { isExpenseReceipt, parseReceiptMeta } from '@/lib/receiptMeta';

const fmt = v => (v ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const netOf = r => (r.amount_net != null ? r.amount_net : (r.amount_gross || 0) / (1 + (r.tax_rate ?? 19) / 100));
const sumNet = list => list.reduce((s, r) => s + netOf(r), 0);
const sumGross = list => list.reduce((s, r) => s + (r.amount_gross || 0), 0);

function monthBefore(month) {
    if (!month) return '';
    const d = new Date(`${month}-01`);
    return format(new Date(d.getFullYear(), d.getMonth() - 1, 1), 'yyyy-MM');
}

function Tile({ title, hint, children }) {
    return (
        <div className="rounded-2xl border border-border bg-card p-3 space-y-2">
            <div>
                <p className="text-[11.5px] leading-none text-muted-foreground">{title}</p>
                {hint && <p className="text-[10px] text-muted-foreground/70 mt-1">{hint}</p>}
            </div>
            {children}
        </div>
    );
}

/** Statistik zu Belegen, Lieferanten, Preisen und Pfand — nur aus vorhandenen Daten. */
export default function ReceiptStats({ receipts = [], priceHistory = [], month }) {
    const stats = useMemo(() => {
        const expense = receipts.filter(isExpenseReceipt);
        const monthReceipts = expense.filter(r => r.receipt_date?.startsWith(month));
        const prevReceipts = expense.filter(r => r.receipt_date?.startsWith(monthBefore(month)));

        const cutoff = format(subDays(new Date(), 90), 'yyyy-MM-dd');
        const suppliers = new Map();
        expense
            .filter(r => (r.receipt_date || '') >= cutoff)
            .forEach(r => {
                const name = (r.supplier_name || 'Unbekannt').trim();
                const entry = suppliers.get(name) || { name, net: 0, gross: 0 };
                entry.net += netOf(r);
                entry.gross += r.amount_gross || 0;
                suppliers.set(name, entry);
            });

        return {
            net: sumNet(monthReceipts),
            gross: sumGross(monthReceipts),
            prevNet: sumNet(prevReceipts),
            topSuppliers: [...suppliers.values()].sort((a, b) => b.gross - a.gross).slice(0, 3),
            priceChanges: priceHistory.slice(0, 10),
            deposit: receipts.reduce((s, r) => s + parseReceiptMeta(r).deposit_total, 0),
        };
    }, [receipts, priceHistory, month]);

    return (
        <div className="grid grid-cols-2 gap-3">
            <Tile
                title="Wareneinsatz"
                hint={month ? format(new Date(`${month}-01`), 'MMMM yyyy', { locale: de }) : ''}
            >
                <div className="grid grid-cols-2 gap-2">
                    <div>
                        <p className="text-[15px] font-semibold text-foreground tabular-nums">{fmt(stats.net)} €</p>
                        <p className="text-[10px] text-muted-foreground">netto</p>
                    </div>
                    <div>
                        <p className="text-[15px] font-semibold text-foreground tabular-nums">{fmt(stats.gross)} €</p>
                        <p className="text-[10px] text-muted-foreground">brutto</p>
                    </div>
                </div>
                <p className="text-[10px] text-muted-foreground">Vormonat {fmt(stats.prevNet)} € netto</p>
            </Tile>

            <Tile title="Pfandsaldo" hint="aus allen Belegen">
                <p className="text-[15px] font-semibold text-foreground tabular-nums">{fmt(stats.deposit)} €</p>
                <p className="text-[10px] text-muted-foreground">gezahltes Pfand</p>
            </Tile>

            <Tile title="Top-Lieferanten" hint="letzte 90 Tage">
                {stats.topSuppliers.length === 0 ? (
                    <p className="text-[11.5px] text-muted-foreground">Noch keine Belege</p>
                ) : (
                    <div className="space-y-1.5">
                        {stats.topSuppliers.map(s => (
                            <div key={s.name} className="flex items-baseline justify-between gap-2">
                                <span className="text-[11.5px] text-foreground truncate">{s.name}</span>
                                <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                                    {fmt(s.net)} / {fmt(s.gross)} €
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </Tile>

            <Tile title="Preisentwicklung" hint="letzte 10 Änderungen">
                {stats.priceChanges.length === 0 ? (
                    <p className="text-[11.5px] text-muted-foreground">Noch keine Preisänderungen</p>
                ) : (
                    <div className="space-y-1.5">
                        {stats.priceChanges.map(p => (
                            <div key={p.id} className="flex items-baseline justify-between gap-2">
                                <span className="text-[11.5px] text-foreground truncate">{p.article_name}</span>
                                <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                                    {fmt(p.old_price)} → {fmt(p.new_price)} €
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </Tile>
        </div>
    );
}