import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { fmtNum, fmtPct } from '@/lib/salesAnalysis';
import Money from '@/components/money/Money';
import MatchChip from '@/components/sales-analysis/MatchChip';
import MissingMenuItemsDialog from '@/components/sales-analysis/MissingMenuItemsDialog';

const LIMIT = 100;

const COLUMNS = [
    { key: 'name', label: 'Artikel', align: 'left' },
    { key: 'match', label: 'Zuordnung', align: 'left', sortable: false },
    { key: 'quantity', label: 'Menge', align: 'right' },
    { key: 'revenue', label: 'Umsatz', align: 'right' },
    { key: 'share', label: 'Anteil', align: 'right' },
    { key: 'costBasis', label: 'Kostenbasis', align: 'left', sortable: false },
    { key: 'contribution', label: 'Deckungsbeitrag', align: 'right' },
    { key: 'contributionPct', label: 'DB %', align: 'right' },
];

const COST_BASIS_LABEL = { recipe: 'Rezept', article: 'Artikel', none: 'keine' };

/**
 * Artikel-Liste des Zeitraums: Menge, Umsatz, Anteil, Deckungsbeitrag.
 * Sortierbar, mit Suche, Kategorie-Filter und Zuordnung (Karte / Artikel / fehlt).
 * Mobil einzeilig scrollbar.
 */
export default function ArticlesCard({ articles, label }) {
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('alle');
    const [onlyMissing, setOnlyMissing] = useState(false);
    const [createOpen, setCreateOpen] = useState(false);
    const [sort, setSort] = useState({ key: 'revenue', dir: 'desc' });

    const missingRows = useMemo(
        () => articles.rows.filter((r) => r.match === 'missing'),
        [articles.rows],
    );

    const rows = useMemo(() => {
        const q = query.trim().toLowerCase();
        const filtered = articles.rows.filter((r) => {
            if (onlyMissing && r.match !== 'missing') return false;
            if (category !== 'alle' && r.category !== category) return false;
            if (!q) return true;
            return r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q);
        });
        const dir = sort.dir === 'asc' ? 1 : -1;
        return filtered.sort((a, b) => {
            if (sort.key === 'name') return a.name.localeCompare(b.name, 'de') * dir;
            const av = a[sort.key] ?? -1;
            const bv = b[sort.key] ?? -1;
            return (av - bv) * dir;
        });
    }, [articles.rows, query, category, onlyMissing, sort]);

    const toggleSort = (key) => setSort((prev) => (
        prev.key === key
            ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
            : { key, dir: key === 'name' ? 'asc' : 'desc' }
    ));

    const visible = rows.slice(0, LIMIT);

    return (
        <Card className="p-4">
            <div className="card-head">
                <div className="min-w-0">
                    <p className="card-head-title">Artikel</p>
                    <p className="card-head-meta">
                        {articles.rows.length} Artikel · {label} · Deckungsbeitrag aus Rezeptkosten
                    </p>
                </div>
            </div>

            <div className="flex items-center gap-2 mt-3">
                <div className="relative flex-1 min-w-0">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                    <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Artikel suchen…"
                        className="w-full h-9 pl-9 pr-3 rounded-xl bg-surface border border-transparent text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/40"
                    />
                </div>
                <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="h-9 shrink-0 max-w-[46%] rounded-xl bg-surface border border-transparent px-2 text-[12.5px] text-foreground focus:outline-none focus:border-primary/40"
                >
                    <option value="alle">Alle Kategorien</option>
                    {articles.categories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                    ))}
                </select>
            </div>

            <div className="mt-2 flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => setOnlyMissing((v) => !v)}
                    className={cn(
                        'h-9 px-3 rounded-xl text-[12.5px] font-medium border transition-colors shrink-0',
                        onlyMissing
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-surface text-muted-foreground border-transparent hover:text-foreground',
                    )}
                >
                    nur fehlende{articles.missingCount ? ` (${articles.missingCount})` : ''}
                </button>
                <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    disabled={!missingRows.length}
                    className={cn(
                        'h-9 px-3 rounded-xl text-[12.5px] font-medium border flex items-center gap-1.5 transition-colors min-w-0',
                        missingRows.length
                            ? 'border-primary/40 text-primary hover:bg-primary/10'
                            : 'border-border text-muted-foreground/50 cursor-not-allowed',
                    )}
                >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Fehlende als Menüpunkte anlegen</span>
                </button>
            </div>

            <div className="mt-3 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                <div className="stat-block">
                    <p className="stat-label">Menge</p>
                    <p className="stat-value mt-1">{fmtNum(articles.quantity, 0)}</p>
                </div>
                <div className="stat-block">
                    <p className="stat-label">Umsatz</p>
                    <p className="stat-value mt-1"><Money value={articles.revenue} /></p>
                </div>
                <div className="stat-block">
                    <p className="stat-label">Deckungsbeitrag</p>
                    <p className="stat-value mt-1"><Money value={articles.contribution} /></p>
                </div>
                <div className="stat-block">
                    <p className="stat-label">DB-Quote</p>
                    <p className="stat-value mt-1">
                        {articles.contributionPct == null ? '–' : fmtPct(articles.contributionPct)}
                    </p>
                </div>
                <div className="stat-block">
                    <p className="stat-label">mit Kostenbasis</p>
                    <p className="stat-value mt-1">
                        {articles.withCost}
                        <span className="text-[12px] font-normal text-muted-foreground"> / {articles.rows.length}</span>
                    </p>
                </div>
                <div className="stat-block">
                    <p className="stat-label">ohne Kostenbasis</p>
                    <p className="stat-value mt-1">
                        {articles.withoutCost}
                        <span className="text-[12px] font-normal text-muted-foreground"> · nicht in der Summe</span>
                    </p>
                </div>
                <div className="stat-block">
                    <p className="stat-label">in der Karte</p>
                    <p className="stat-value mt-1">
                        {fmtPct(articles.menuShare)}
                        <span className="text-[12px] font-normal text-muted-foreground"> · {articles.menuCount}</span>
                    </p>
                </div>
                <div className="stat-block">
                    <p className="stat-label">fehlt</p>
                    <p className="stat-value mt-1">
                        {articles.missingCount}
                        <span className="text-[12px] font-normal text-muted-foreground"> / {articles.rows.length}</span>
                    </p>
                </div>
            </div>

            <div className="mt-3 overflow-x-auto scrollbar-hide -mx-1">
                <table className="w-full min-w-[720px] text-[12px]">
                    <thead>
                        <tr className="text-muted-foreground">
                            {COLUMNS.map((c) => (
                                <th
                                    key={c.key}
                                    className={cn(
                                        'py-1.5 px-1 font-medium whitespace-nowrap',
                                        c.align === 'right' ? 'text-right' : 'text-left',
                                    )}
                                >
                                    {c.sortable === false ? (
                                        <span>{c.label}</span>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => toggleSort(c.key)}
                                            className={cn(
                                                'inline-flex items-center gap-1 hover:text-foreground transition-colors',
                                                sort.key === c.key && 'text-foreground font-semibold',
                                            )}
                                        >
                                            {c.label}
                                            {sort.key === c.key && (
                                                sort.dir === 'desc'
                                                    ? <ArrowDown className="w-3 h-3" />
                                                    : <ArrowUp className="w-3 h-3" />
                                            )}
                                        </button>
                                    )}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {visible.map((r) => (
                            <tr key={r.key} className="border-t border-border/60">
                                <td className="py-1.5 px-1 min-w-[160px]">
                                    <p className="text-foreground truncate max-w-[220px]">{r.name}</p>
                                    <p className="text-[10.5px] text-muted-foreground truncate max-w-[220px]">{r.category}</p>
                                </td>
                                <td className="py-1.5 px-1">
                                    <MatchChip match={r.match} />
                                </td>
                                <td className="py-1.5 px-1 text-right tabular-nums text-foreground">
                                    {fmtNum(r.quantity, 0)}
                                </td>
                                <td className="py-1.5 px-1 text-right tabular-nums text-foreground">
                                    <Money value={r.revenue} />
                                </td>
                                <td className="py-1.5 px-1 text-right tabular-nums text-muted-foreground">
                                    {fmtPct(r.share)}
                                </td>
                                <td className="py-1.5 px-1">
                                    <span className={cn(
                                        'text-[11px] whitespace-nowrap',
                                        r.costBasis === 'none' ? 'text-muted-foreground' : 'text-foreground',
                                    )}>
                                        {COST_BASIS_LABEL[r.costBasis] || 'keine'}
                                    </span>
                                </td>
                                <td className="py-1.5 px-1 text-right tabular-nums">
                                    {r.hasCost
                                        ? <Money value={r.contribution} className="text-foreground" />
                                        : <span className="text-muted-foreground" title="Ohne Kostenbasis — zählt nicht in die Summe">–</span>}
                                </td>
                                <td className="py-1.5 px-1 text-right tabular-nums text-muted-foreground">
                                    {r.contributionPct == null ? '–' : fmtPct(r.contributionPct)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {rows.length === 0 && (
                <p className="text-[12px] text-muted-foreground py-4 text-center">
                    Kein Artikel passt zu Suche und Filter.
                </p>
            )}
            {rows.length > LIMIT && (
                <p className="text-[11px] text-muted-foreground mt-2">
                    Top {LIMIT} von {rows.length} — Suche und Kategorie grenzen die Liste ein.
                </p>
            )}

            <MissingMenuItemsDialog
                open={createOpen}
                onOpenChange={setCreateOpen}
                rows={missingRows}
            />
        </Card>
    );
}