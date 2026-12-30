import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { fmtNum, fmtPct } from '@/lib/salesAnalysis';
import Money, { useMoneyText } from '@/components/money/Money';

/** Absolutwert der Veränderung — je nach Kachel Geld, Stück oder Prozentpunkte. */
function absText(value, unit, money) {
    if (unit === 'money') return money(value);
    if (unit === 'pct') return `${fmtNum(value)} Pp`;
    return fmtNum(value, 0);
}

function DeltaLine({ cur, prev, unit = 'money', inverse, hasPreviousYear, money }) {
    if (!hasPreviousYear) {
        return <p className="text-[11px] text-muted-foreground mt-1">kein Vorjahr vorhanden</p>;
    }
    if (prev == null || prev === 0) {
        return <p className="text-[11px] text-muted-foreground mt-1">kein Vergleichswert im Vorjahr</p>;
    }

    const diff = (Number(cur) || 0) - prev;
    const rel = (diff / Math.abs(prev)) * 100;

    if (Math.abs(diff) < 0.005) {
        return (
            <p className="flex items-center gap-1 text-[11px] text-muted-foreground mt-1">
                <Minus className="w-3 h-3" /> 0 · 0 %
            </p>
        );
    }

    const up = diff > 0;
    const good = inverse ? !up : up;
    const Icon = up ? ArrowUpRight : ArrowDownRight;

    return (
        <p className={cn(
            'flex items-center gap-1 text-[11px] font-medium mt-1 tabular-nums',
            good ? 'text-status-ok' : 'text-status-danger',
        )}>
            <Icon className="w-3 h-3 shrink-0" />
            {up ? '+' : '−'}{absText(Math.abs(diff), unit, money)}
            <span className="text-muted-foreground font-normal">·</span>
            {up ? '+' : '−'}{fmtNum(Math.abs(rel))} %
        </p>
    );
}

export default function SalesKpiGrid({ current, previousYear, articles, previousArticles, hasPreviousYear }) {
    const money = useMoneyText();
    // Ohne Verkaufsbericht gibt es keine Artikelmengen — dann bleibt die Kachel leer.
    const articlesPerBon = current.transactions && articles.rows.length
        ? articles.quantity / current.transactions
        : null;
    const prevArticlesPerBon = previousYear.transactions && previousArticles.rows.length
        ? previousArticles.quantity / previousYear.transactions
        : null;

    const tiles = [
        {
            label: 'Umsatz', unit: 'money',
            value: <Money value={current.revenue} />,
            cur: current.revenue, prev: previousYear.revenue,
        },
        {
            label: 'Transaktionen', unit: 'count',
            value: current.transactions ? fmtNum(current.transactions, 0) : '–',
            cur: current.transactions, prev: previousYear.transactions,
        },
        {
            label: 'Durchschnittsbon', unit: 'money',
            value: current.avgBon != null ? <Money value={current.avgBon} /> : '–',
            cur: current.avgBon, prev: previousYear.avgBon,
        },
        {
            label: 'Artikel je Bon', unit: 'count',
            value: articlesPerBon != null ? fmtNum(articlesPerBon, 2) : '–',
            cur: articlesPerBon, prev: prevArticlesPerBon,
        },
        {
            label: 'Ø Umsatz je Öffnungstag', unit: 'money',
            value: <Money value={current.avgPerDay} />,
            cur: current.avgPerDay, prev: previousYear.avgPerDay,
        },
        {
            label: 'Öffnungstage', unit: 'count',
            value: String(current.openingDays),
            cur: current.openingDays, prev: previousYear.openingDays,
        },
        {
            label: 'Kartenquote', unit: 'pct',
            value: fmtPct(current.cardShare),
            cur: current.cardShare, prev: previousYear.cardShare,
        },
        {
            label: 'Personalquote', unit: 'pct', inverse: true,
            value: fmtPct(current.laborQuote),
            cur: current.laborQuote, prev: previousYear.laborQuote,
        },
    ];

    return (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
            {tiles.map((t) => (
                <Card key={t.label} className="p-3.5">
                    <p className="text-[11.5px] leading-tight text-muted-foreground">{t.label}</p>
                    <p className="text-[20px] font-semibold leading-none tracking-tight text-foreground tabular-nums mt-2">
                        {t.value}
                    </p>
                    <DeltaLine
                        cur={t.cur}
                        prev={t.prev}
                        unit={t.unit}
                        inverse={t.inverse}
                        hasPreviousYear={hasPreviousYear}
                        money={money}
                    />
                </Card>
            ))}
        </div>
    );
}