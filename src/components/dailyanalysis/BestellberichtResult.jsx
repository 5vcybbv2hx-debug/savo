import React from 'react';
import { format, parseISO } from 'date-fns';
import { Check, ShieldCheck, AlertTriangle } from 'lucide-react';

const euro = (value) => `${(Number(value) || 0).toFixed(2).replace('.', ',')} €`;

const dayLabel = (value) => {
    try {
        return format(parseISO(value), 'dd.MM.yyyy');
    } catch {
        return value;
    }
};

function DayBlock({ day }) {
    return (
        <div className="rounded-xl bg-surface p-3">
            <p className="text-[12px] font-medium text-foreground">{dayLabel(day.business_date)}</p>
            <div className="grid grid-cols-3 gap-x-2 gap-y-2 mt-2">
                <div>
                    <p className="text-[11px] text-muted-foreground">Bons</p>
                    <p className="text-sm font-semibold text-foreground tabular-nums">{day.order_count}</p>
                </div>
                <div>
                    <p className="text-[11px] text-muted-foreground">Bar</p>
                    <p className="text-sm font-semibold text-foreground tabular-nums">{euro(day.revenue_cash)}</p>
                </div>
                <div>
                    <p className="text-[11px] text-muted-foreground">Karte</p>
                    <p className="text-sm font-semibold text-foreground tabular-nums">{euro(day.revenue_ec)}</p>
                </div>
                <div>
                    <p className="text-[11px] text-muted-foreground">Andere Bezahlart</p>
                    <p className="text-sm font-semibold text-foreground tabular-nums">{euro(day.other_total)}</p>
                </div>
                {(Number(day.refund_total) || 0) !== 0 && (
                    <div>
                        <p className="text-[11px] text-muted-foreground">Erstattungen</p>
                        <p className="text-sm font-semibold text-foreground tabular-nums">{euro(day.refund_total)}</p>
                    </div>
                )}
                <div>
                    <p className="text-[11px] text-muted-foreground">Stornos</p>
                    <p className="text-sm font-semibold text-foreground tabular-nums">
                        {day.storno_count} · {euro(day.storno_sum)}
                    </p>
                </div>
            </div>
        </div>
    );
}

export default function BestellberichtResult({ result, onOverride, busyDay }) {
    if (!result) return null;
    const { days = [], conflicts = [], discountHints = [], stornoHints = [], hintCount = 0 } = result;

    return (
        <div className="space-y-3">
            <div className="space-y-2">
                {days.map((day) => (
                    <DayBlock key={day.business_date} day={day} />
                ))}
            </div>

            {days.length > 0 && (
                <div className="flex items-center gap-1.5 text-[11.5px] text-status-ok">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    Werte in der Vorbelegung übernommen
                </div>
            )}

            {conflicts.length > 0 && (
                <div className="rounded-xl border border-status-warn/30 bg-status-warn/10 p-3 space-y-2.5">
                    <div className="flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-status-warn shrink-0 mt-0.5" />
                        <p className="text-[12px] font-medium text-status-warn">
                            Nicht übernommen — Tag hat schon Werte aus dem Tagesabschluss
                        </p>
                    </div>
                    {conflicts.map((c) => (
                        <div key={c.day.business_date} className="space-y-1.5">
                            <p className="text-[11.5px] text-status-warn tabular-nums">
                                {dayLabel(c.day.business_date)} — Bericht: Bar {euro(c.day.revenue_cash)} · Karte{' '}
                                {euro(c.day.revenue_ec)} · Andere {euro(c.day.other_total)} / Gespeichert: Bar{' '}
                                {euro(c.existing.revenue_cash)} · Karte {euro(c.existing.revenue_ec)}
                            </p>
                            <button
                                type="button"
                                onClick={() => onOverride?.(c)}
                                disabled={busyDay === c.day.business_date}
                                className="h-7 px-2.5 rounded-lg border border-status-warn/40 text-[11px] font-medium text-status-warn hover:bg-status-warn/15 transition-colors disabled:opacity-50"
                            >
                                {busyDay === c.day.business_date ? 'Übernehmen …' : 'Bericht übernehmen'}
                            </button>
                        </div>
                    ))}
                </div>
            )}

            <div className="pt-3 border-t border-border/50 space-y-2">
                <div className="flex items-center gap-1.5">
                    {hintCount > 0 ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-status-warn shrink-0" />
                    ) : (
                        <ShieldCheck className="w-3.5 h-3.5 text-status-ok shrink-0" />
                    )}
                    <p className="text-[12px] font-medium text-foreground">
                        {hintCount > 0
                            ? `Kassenkontrolle: ${hintCount} ${hintCount === 1 ? 'Hinweis' : 'Hinweise'}`
                            : 'Kassenkontrolle: nichts Auffälliges'}
                    </p>
                </div>

                {(discountHints.length > 0 || stornoHints.length > 0) && (
                    <div className="space-y-1.5">
                        {discountHints.map((h, i) => (
                            <div
                                key={`d-${h.bon}-${i}`}
                                className="flex items-baseline justify-between gap-2 rounded-lg bg-status-warn/10 px-2.5 py-1.5"
                            >
                                <p className="text-[11.5px] text-foreground min-w-0 truncate">
                                    Rabatt Bon {h.bon || '—'} · {h.employee}
                                </p>
                                <p className="text-[11.5px] font-semibold text-status-warn tabular-nums shrink-0">
                                    {euro(h.amount)} · {h.percent.toFixed(1).replace('.', ',')} %
                                </p>
                            </div>
                        ))}
                        {stornoHints.map((h) => (
                            <div
                                key={`s-${h.name}`}
                                className="flex items-baseline justify-between gap-2 rounded-lg bg-status-warn/10 px-2.5 py-1.5"
                            >
                                <p className="text-[11.5px] text-foreground min-w-0 truncate">
                                    Stornos {h.name} · {h.count}×
                                </p>
                                <p className="text-[11.5px] font-semibold text-status-warn tabular-nums shrink-0">
                                    {euro(h.sum)}
                                </p>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}