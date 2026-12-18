import React from 'react';
import { eur } from './format';

const TILES = [
    { key: 'purchaseNet', label: 'Einkauf netto', money: true },
    { key: 'goodsNet', label: 'davon Wareneinsatz', money: true },
    { key: 'nonGoodsNet', label: 'davon Nicht-Ware', money: true },
    { key: 'depositNet', label: 'Pfand-Saldo', money: true },
    { key: 'receipts', label: 'Belege', money: false },
    { key: 'openCount', label: 'Offene Positionen', money: false },
];

function deltaText(current, previous, money) {
    const diff = (current || 0) - (previous || 0);
    if (!previous && !current) return 'kein Vormonatswert';
    const sign = diff > 0 ? '+' : '';
    const value = money ? `${sign}${eur(diff)}` : `${sign}${diff}`;
    return `Vormonat ${value}`;
}

export default function StatsKpis({ current, previous }) {
    return (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            {TILES.map(tile => {
                const value = current?.[tile.key] || 0;
                const prev = previous?.[tile.key] || 0;
                const diff = value - prev;
                const tone = diff === 0
                    ? 'text-muted-foreground'
                    : tile.money
                        ? (diff > 0 ? 'text-status-warn' : 'text-status-ok')
                        : 'text-foreground';

                return (
                    <div key={tile.key} className="rounded-2xl border border-border bg-card p-4">
                        <p className="text-[11px] leading-none text-muted-foreground">{tile.label}</p>
                        <p className="mt-2 text-[19px] font-semibold leading-none tracking-tight text-foreground tabular-nums">
                            {tile.money ? eur(value) : value}
                        </p>
                        <p className={`mt-2 text-[11px] leading-none tabular-nums ${tone}`}>
                            {deltaText(value, prev, tile.money)}
                        </p>
                    </div>
                );
            })}
        </div>
    );
}