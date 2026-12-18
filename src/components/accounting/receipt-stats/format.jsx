export const eur = n => `${(n || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
export const eurPrecise = n => `${(n || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} €`;
export const qty = n => (n || 0).toLocaleString('de-DE', { maximumFractionDigits: 2 });
export const pct = n => `${n > 0 ? '+' : ''}${(n || 0).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
export const dateDe = value => (value ? String(value).slice(8, 10) + '.' + String(value).slice(5, 7) + '.' : '—');

/** Eine Akzentfarbe, abgestufte Deckkraft — SAVO-Blau bleibt der einzige Farbton. */
export const SERIES_COLORS = [
    'hsl(var(--primary))',
    'hsl(var(--primary) / 0.72)',
    'hsl(var(--primary) / 0.52)',
    'hsl(var(--primary) / 0.36)',
    'hsl(var(--primary) / 0.24)',
    'hsl(var(--primary) / 0.15)',
    'hsl(var(--muted-foreground) / 0.45)',
];

export const AXIS_TICK = { fontSize: 11, fill: 'hsl(var(--muted-foreground))' };
export const TOOLTIP_STYLE = {
    background: 'hsl(var(--popover))',
    border: '1px solid hsl(var(--border))',
    borderRadius: 12,
    fontSize: 12,
    color: 'hsl(var(--popover-foreground))',
};

export function StatsCard({ title, subtitle, action, children, className = '' }) {
    return (
        <section className={`rounded-2xl border border-border bg-card p-4 ${className}`}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-[13.5px] font-medium text-foreground leading-snug">{title}</h2>
                    {subtitle && <p className="text-[11px] text-muted-foreground mt-1">{subtitle}</p>}
                </div>
                {action}
            </div>
            <div className="mt-4">{children}</div>
        </section>
    );
}

export function EmptyHint({ text = 'Noch keine Positionen erfasst' }) {
    return <p className="py-8 text-center text-[12px] text-muted-foreground">{text}</p>;
}