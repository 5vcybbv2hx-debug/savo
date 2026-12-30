import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { fmtNum, fmtPct } from '@/lib/salesAnalysis';
import Money from '@/components/money/Money';

const LIMIT = 100;

const COLUMNS = [
    { key: 'name', label: 'Artikel', align: 'left' },
    { key: 'quantity', label: 'Menge', align: 'right' },
    { key: 'revenue', label: 'Umsatz', align: 'right' },
    { key: 'share', label: 'Anteil', align: 'right' },
    { key: 'contribution', label: 'Deckungsbeitrag', align: 'right' },
];

/**
 * Artikel-Liste des Zeitraums: Menge, Umsatz, Anteil, Deckungsbeitrag.
 * Sortierbar, mit Suche und Kategorie-Filter. Mobil einzeilig scrollbar.
 */
export default function ArticlesCard({ articles, label }) {
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('alle');
    const [sort, setSort] = useState({ key: 'revenue', dir: 'desc' });

    const rows = useMemo(() => {
        const q = query.trim().toLowerCase();
        const filtered = articles.rows.filter((r) => {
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
    }, [articles.rows, query, category, sort]);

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
                        {articles.rows.length} Artikel · {label} · Deckungsbeitrag aus dem Einkaufspreis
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

            <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2">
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
                    <p className="stat-label">mit Einkaufspreis</p>
                    <p className="stat-value mt-1">
                        {articles.withCost}
                        <span className="text-[12px] font-normal text-muted-foreground"> / {articles.rows.length}</span>
                    </p>
                </div>
            </div>

            <div className="mt-3 overflow-x-auto scrollbar-hide -mx-1">
                <table className="w-full min-w-[540px] text-[12px]">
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
                                    {!r.article && (
                                        <p className="text-[10.5px] text-status-warn">nicht im Artikelstamm</p>
                                    )}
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
                                <td className="py-1.5 px-1 text-right tabular-nums">
                                    {r.hasCost
                                        ? <Money value={r.contribution} className="text-foreground" />
                                        : <span className="text-muted-foreground" title="Kein Artikel mit Einkaufspreis zugeordnet">–</span>}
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
        </Card>
    );
}