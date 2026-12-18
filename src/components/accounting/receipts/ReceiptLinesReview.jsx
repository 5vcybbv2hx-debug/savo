import React from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { UNIT_LABELS, lineUnitsPerPack } from '@/lib/receiptMeta';
import { cn } from '@/lib/utils';

const fmt = n => (n || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtQty = n => (n || 0).toLocaleString('de-DE', { maximumFractionDigits: 2 });

/**
 * Prüfliste der ausgelesenen Belegzeilen.
 * Pfand-, Fracht-, Energie- und Rabattzeilen haben keine Checkbox und
 * fließen nie in einen Artikelpreis.
 */
export default function ReceiptLinesReview({ decisions = [], articles = [], onChange }) {
    if (decisions.length === 0) return null;

    return (
        <div className="space-y-2">
            <p className="text-[13.5px] font-medium text-foreground">Positionen prüfen</p>

            {decisions.map((d, i) => {
                const line = d.line || {};
                const article = articles.find(a => a.id === d.article_id) || null;
                const units = lineUnitsPerPack(line);
                const perPack = d.unit_price_net * units;
                const unitLabel = UNIT_LABELS[line.unit] || line.unit || 'Stück';

                if (!d.eligible) {
                    return (
                        <div
                            key={i}
                            className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-secondary/30 px-3 py-2.5 min-h-[44px]"
                        >
                            <p className="text-[13.5px] text-muted-foreground truncate">{line.description || 'Belegzeile'}</p>
                            <p className="text-[13.5px] font-medium text-foreground tabular-nums shrink-0">
                                {line.line_total_net != null ? `${fmt(line.line_total_net)} €` : '—'}
                            </p>
                        </div>
                    );
                }

                return (
                    <div key={i} className="space-y-2 rounded-2xl border border-border bg-card p-3">
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <p className="text-[13.5px] font-medium text-foreground truncate">
                                    {line.description || 'Ohne Bezeichnung'}
                                </p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                    {fmtQty(line.quantity)} {unitLabel}
                                    {units > 1 ? ` · ${units} je Gebinde` : ''}
                                    {line.supplier_article_number ? ` · Nr. ${line.supplier_article_number}` : ''}
                                </p>
                            </div>
                            <span className={cn(
                                'text-[11px] shrink-0',
                                d.match_source === 'artikelnummer_alternativ' ? 'text-status-warn' : 'text-muted-foreground'
                            )}>
                                {d.match_source === 'artikelnummer'
                                    ? 'Nr.-Treffer'
                                    : d.match_source === 'artikelnummer_alternativ' ? 'Alternativartikel'
                                        : d.match_source === 'lieferantenbezeichnung' ? 'Lieferantenname'
                                            : d.match_source === 'manuell' ? 'manuell zugeordnet'
                                                : d.match_source === 'name' ? 'Namens-Treffer' : 'kein Artikel'}
                            </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div className="stat-block">
                                <p className="stat-value text-[13.5px] tabular-nums">{fmt(d.unit_price_net)} €</p>
                                <p className="stat-label">netto je {unitLabel}</p>
                            </div>
                            <div className="stat-block">
                                <p className="stat-value text-[13.5px] tabular-nums">{fmt(perPack)} €</p>
                                <p className="stat-label">netto je Gebinde</p>
                            </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 min-h-[44px]">
                            <p className="text-[11.5px] text-muted-foreground truncate">
                                {article
                                    ? `${article.name} · aktuell ${article.purchase_price != null ? `${fmt(article.purchase_price)} €` : '—'}`
                                    : 'kein Artikel'}
                            </p>
                            {article ? (
                                <label className="flex items-center gap-2 shrink-0 cursor-pointer">
                                    <Checkbox checked={!!d.checked} onCheckedChange={v => onChange(i, { checked: !!v })} />
                                    <span className="text-[13px] text-foreground">Preis übernehmen</span>
                                </label>
                            ) : (
                                <Select value="" onValueChange={v => onChange(i, { article_id: v, match_source: 'manuell', checked: d.unit_price_net > 0 })}>
                                    <SelectTrigger className="h-9 w-[150px]"><SelectValue placeholder="Artikel wählen" /></SelectTrigger>
                                    <SelectContent>
                                        {articles.map(a => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}