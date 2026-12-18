import React, { useMemo, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Search, TrendingUp, X } from 'lucide-react';
import { articleIndex, priceSeries, priceChange } from '@/lib/receiptStats';
import { eurPrecise, pct, dateDe, AXIS_TICK, TOOLTIP_STYLE, StatsCard, EmptyHint } from './format';

export default function PriceDevelopment({ lines = [], increases = [] }) {
    const [search, setSearch] = useState('');
    const [selectedKey, setSelectedKey] = useState(null);

    const articles = useMemo(() => articleIndex(lines), [lines]);
    const activeKey = selectedKey || articles[0]?.key || null;
    const active = articles.find(article => article.key === activeKey) || null;
    const series = useMemo(() => priceSeries(lines, activeKey), [lines, activeKey]);
    const change = priceChange(series);

    const results = search.trim()
        ? articles.filter(article => article.name.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 6)
        : [];

    return (
        <StatsCard title="Preisentwicklung je Artikel" subtitle="Netto-Einkaufspreis je Einheit über die Zeit">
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
                                onClick={() => { setSelectedKey(article.key); setSearch(''); }}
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
                        {change && (
                            <span className={`text-[11px] font-semibold shrink-0 tabular-nums ${change.pct > 0 ? 'text-status-warn' : 'text-status-ok'}`}>
                                {pct(change.pct)}
                            </span>
                        )}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                        {active.suppliers.join(' · ')}
                    </p>

                    {series.length < 2 ? (
                        <EmptyHint text="Für diesen Artikel liegt erst ein Preis vor" />
                    ) : (
                        <ResponsiveContainer width="100%" height={190}>
                            <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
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
                                    formatter={(value, _name, point) => [eurPrecise(value), point?.payload?.supplier || 'Preis']}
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
                                onClick={() => setSelectedKey(item.key)}
                                className="w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-secondary/60"
                            >
                                <span className="flex-1 truncate text-[12px] text-foreground">{item.name}</span>
                                <span className="text-[11px] tabular-nums text-muted-foreground shrink-0">
                                    {eurPrecise(item.first)} → {eurPrecise(item.last)}
                                </span>
                                <span className="text-[11px] font-semibold tabular-nums text-status-warn shrink-0 w-[52px] text-right">
                                    {pct(item.pct)}
                                </span>
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </StatsCard>
    );
}