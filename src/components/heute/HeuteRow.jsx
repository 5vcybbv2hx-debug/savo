import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

/**
 * Eine Zeile der Tagesliste: Icon, Titel, Untertitel, optional Badge, Chevron.
 * Entweder als Link (to) oder als Aktion (onClick).
 */
export default function HeuteRow({ icon: Icon, title, subtitle, badge, to, onClick }) {
    const inner = (
        <>
            <div className="w-9 h-9 rounded-xl bg-surface flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5 text-muted-foreground" />
            </div>
            <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium text-foreground truncate">{title}</p>
                {subtitle && (
                    <p className="text-[11.5px] text-muted-foreground mt-0.5 truncate">{subtitle}</p>
                )}
            </div>
            {badge !== undefined && badge !== null && badge !== '' && (
                <span className="chip bg-primary/10 text-primary tabular-nums shrink-0">{badge}</span>
            )}
            <ChevronRight className="w-4 h-4 text-muted-foreground/60 shrink-0" />
        </>
    );

    const className = 'flex items-center gap-3 w-full min-h-[52px] px-3 py-2 rounded-2xl border border-border/50 bg-card text-left transition-transform active:scale-[0.99]';

    if (to) {
        return <Link to={to} className={className}>{inner}</Link>;
    }

    return (
        <button type="button" onClick={onClick} className={className}>
            {inner}
        </button>
    );
}