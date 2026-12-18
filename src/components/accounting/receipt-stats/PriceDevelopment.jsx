import React, { useMemo, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Search, TrendingUp, X } from 'lucide-react';
import { articleIndex, priceGroups, kgComparison } from '@/lib/receiptStats';
import { eurPrecise, pct, dateDe, AXIS_TICK, TOOLTIP_STYLE, StatsCard, EmptyHint } from './format';

const UNIT_LABELS = {
    KI: 'Kiste', Kt: 'Kiste', KT: 'Kiste', KS: 'Kiste', NE: 'Netz',
    ST: 'Stück', St: 'Stück', kg: 'kg', Ka: 'Kasten', Fl: 'Flasche',
    Do: 'Dose', Fa: 'Fass', Ba: 'Bag',
};
const unitLabel = unit => UNIT_LABELS[unit] || unit;

function ChangeBadge({ change, className = '' }) {
    if (!change) return null;
    if (change.outlier) {
        return (
            <span className={`chip bg-status-warn/10 text-status-warn ${className}`} title="Sprung über 50 % — meist eine falsche Einheit">
                Einheit prüfen
            </span>
        );
    }
    return (
        <span className={`text-[11px] font-semibold tabular-nums ${change.pct > 0 ? 'text-status-warn' : 'text-status-ok'} ${className}`}>
            {pct(change.pct)}
        </span>
    );
}

export default function PriceDevelopment({ lines = [], increases = [] }) {
    const [search, setSearch] = useState('');
    const [selectedKey, setSelectedKey] = useState(null);
    const [selectedGroup, setSelectedGroup] = useState(null);

    const articles = useMemo(() => articleIndex(lines), [lines]);
    const activeKey = selectedKey || articles[0]?.key || null;
    const active = articles.find(article => article.key === activeKey) || null;
    const groups = useMemo(() => priceGroups(lines, activeKey), [lines, activeKey]);
    const group = groups.find(entry => entry.id === selectedGroup) || groups[0] || null;
    const perKg = useMemo(() => kgComparison(lines, activeKey), [lines, activeKey]);

    const results = search.trim()
        ? articles.filter(article => article.name.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 6)
        : [];

    const pickArticle = key => { setSelectedKey(key); setSelectedGroup(null); setSearch(''); };

    return (
        <StatsCard title="Preisentwicklung je Artikel" subtitle="Netto-Preis je Einheit — je Lieferant und Einheit getrennt">
            <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                <input
                    type="text"
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                    placeholder="Artikel suchen…"
                    className="w-full h-10 pl-9 pr-9 rounded-xl bg-secondary/50 border border-border text-[13.5px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50"
                />
                {search && (
                    <button
                        onClick={() => setSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
                        title="Suche leeren"
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                )}
                {results.length > 0 && (
                    <div className="absolute z-10 left-0 right-0 mt-1 rounded-xl border border-border bg-popover shadow-lg overflow-hidden">
                        {results.map(article => (
                            <button
                                key={article.key}
                                onClick={() => pickArticle(article.key)}
                                className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-secondary/60"
                            >
                                <span className="flex-1 truncate text-[13.5px] text-foreground">{article.name}</span>
                                <span className="text-[11px] text-muted-foreground shrink-0">{article.suppliers.length} Lief.</span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {!active ? (
                <EmptyHint />
            ) : (
                <>
                    <div className="mt-3 flex items-center justify-between gap-2">
                        <p className="text-[13.5px] font-medium text-foreground truncate">{active.name}</p>
                        {group && <ChangeBadge change={group.change} className="shrink-0" />}
                    </div>

                    {groups.length > 1 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                            {groups.map(entry => {
                                const isActive = entry.id === group?.id;
                                return (
                                    <button
                                        key={entry.id}
                                        onClick={() => setSelectedGroup(entry.id)}
                                        className={`chip border ${isActive
                                            ? 'bg-primary/10 text-primary border-primary/30'
                                            : 'bg-surface text-muted-foreground border-border'}`}
                                        title={`${entry.supplier} · ${unitLabel(entry.unit)}`}
                                    >
                                        {entry.supplier} · {unitLabel(entry.unit)}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {!group ? (
                        <EmptyHint text="Für diesen Artikel liegt noch kein Preis vor" />
                    ) : group.series.length < 2 ? (
                        <EmptyHint text="Für diese Kombination liegt erst ein Preis vor" />
                    ) : (
                        <>
                            <p className="mt-1.5 text-[11px] text-muted-foreground">
                                {group.supplier} · {unitLabel(group.unit)} · {group.series.length} Belege
                            </p>
                            <ResponsiveContainer width="100%" height={190}>
                                <LineChart data={group.series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                                    <XAxis
                                        dataKey="date"
                                        tickFormatter={dateDe}
                                        tick={AXIS_TICK}
                                        axisLine={false}
                                        tickLine={false}
                                        minTickGap={16}
                                    />
                                    <YAxis
                                        tick={AXIS_TICK}
                                        axisLine={false}
                                        tickLine={false}
                                        width={54}
                                        domain={['auto', 'auto']}
                                        tickFormatter={v => v.toLocaleString('de-DE', { maximumFractionDigits: 2 })}
                                    />
                                    <Tooltip
                                        contentStyle={TOOLTIP_STYLE}
                                        labelFormatter={dateDe}
                                        formatter={value => [eurPrecise(value), `je ${unitLabel(group.unit)}`]}
                                    />
                                    <Line
                                        type="linear"
                                        dataKey="price"
                                        stroke="hsl(var(--primary))"
                                        strokeWidth={2}
                                        dot={{ r: 2.5, fill: 'hsl(var(--primary))' }}
                                        activeDot={{ r: 4 }}
                                    />
                                </LineChart>
                            </ResponsiveContainer>
                        </>
                    )}

                    {perKg.length > 0 && (
                        <div className="mt-3 rounded-xl bg-surface p-3">
                            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Vergleich je kg</p>
                            <div className="mt-2 space-y-1">
                                {perKg.map(entry => (
                                    <div key={entry.supplier} className="flex items-center gap-2">
                                        <span className="flex-1 truncate text-[12px] text-foreground">{entry.supplier}</span>
                                        <span className="text-[12px] tabular-nums text-foreground shrink-0">
                                            {eurPrecise(entry.price)} / kg
                                        </span>
                                        <ChangeBadge change={entry.change} className="shrink-0 w-[74px] text-right" />
                                    </div>
                                ))}
                            </div>
                            <p className="mt-2 text-[10.5px] text-muted-foreground">
                                Kilopreis = Belegsumme ÷ (Menge × Gebindegröße) — die Vergleichsbasis zwischen Lieferanten.
                            </p>
                        </div>
                    )}
                </>
            )}

            <div className="mt-4 pt-3 border-t border-border">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5" /> Teurer geworden (über 10 %)
                </p>
                {increases.length === 0 ? (
                    <p className="mt-2 text-[12px] text-muted-foreground">Keine Preissteigerung über 10 % im Zeitraum.</p>
                ) : (
                    <div className="mt-2 space-y-1">
                        {increases.slice(0, 8).map(item => (
                            <button
                                key={item.key}
                                onClick={() => { setSelectedKey(item.articleKey); setSelectedGroup(item.groupId); }}
                                className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-secondary/60"
                            >
                                <span className="flex-1 min-w-0">
                                    <span className="block truncate text-[12px] text-foreground">{item.name}</span>
                                    <span className="block truncate text-[10.5px] text-muted-foreground">
                                        {item.supplier} · {unitLabel(item.unit)}
                                    </span>
                                </span>
                                <span className="text-[11px] tabular-nums text-muted-foreground shrink-0">
                                    {eurPrecise(item.first)} → {eurPrecise(item.last)}
                                </span>
                                {item.outlier ? (
                                    <span className="chip bg-status-warn/10 text-status-warn shrink-0">Einheit prüfen</span>
                                ) : (
                                    <span className="text-[11px] font-semibold tabular-nums text-status-warn shrink-0 w-[52px] text-right">
                                        {pct(item.pct)}
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </StatsCard>
    );
}