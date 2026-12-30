import React from 'react';
import { cn } from '@/lib/utils';

const STATES = {
    menu: { label: 'Karte', className: 'bg-status-ok/12 text-status-ok' },
    article: { label: 'Artikel', className: 'bg-primary/12 text-primary' },
    missing: { label: 'fehlt', className: 'bg-status-warn/14 text-status-warn' },
};

/** Zuordnung einer Berichtsposition: Karte · Artikel · fehlt */
export default function MatchChip({ match }) {
    const state = STATES[match] || STATES.missing;
    return (
        <span className={cn('chip whitespace-nowrap', state.className)}>
            {state.label}
        </span>
    );
}