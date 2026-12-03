import React from 'react';
import { Link } from 'react-router-dom';
import { haptics } from '@/components/utils/haptics';

/**
 * Vier flache Kacheln am Seitenende ("Nachschauen").
 * Optik wie die Schnellaktionen: ruhige Karte, Icon in SAVO-Blau, Label darunter.
 */
export default function HeuteTiles({ tiles = [] }) {
    if (tiles.length === 0) return null;

    return (
        <div
            className="grid gap-2"
            style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}
        >
            {tiles.map(({ key, label, icon: Icon, to }) => (
                <Link
                    key={key}
                    to={to}
                    onClick={() => haptics.selection()}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-border/50 bg-card px-1 py-3 min-h-[64px] transition-transform active:scale-[0.97]"
                >
                    <Icon className="w-5 h-5 text-primary" />
                    <span className="text-[11.5px] font-medium text-foreground leading-none truncate max-w-full">
                        {label}
                    </span>
                </Link>
            ))}
        </div>
    );
}