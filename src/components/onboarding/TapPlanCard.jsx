import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { STALE } from '@/lib/queryUtils';
import { Beer, Package } from 'lucide-react';

/**
 * Zapfhahn-Plan — Merkzettel für neue Mitarbeiter:
 * welches Bier hängt an welchem Hahn (Article.tap_number).
 */
export default function TapPlanCard() {
    const { data: articles = [] } = useQuery({
        queryKey: ['articles'],
        queryFn: () => base44.entities.Article.list(),
        staleTime: STALE.MEDIUM,
    });

    const taps = articles
        .filter(a => a.tap_number != null && a.is_active !== false)
        .sort((a, b) => a.tap_number - b.tap_number);

    if (taps.length === 0) return null;

    return (
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
                <Beer className="w-4 h-4 text-status-warn shrink-0" />
                <p className="text-sm font-semibold text-foreground">Zapfhahn-Plan</p>
                <span className="ml-auto text-[11px] text-muted-foreground">welches Bier hängt wo</span>
            </div>
            <div className="divide-y divide-border/40">
                {taps.map(a => (
                    <div key={a.id} className="flex items-center gap-3 px-4 py-2.5">
                        <span className="w-9 h-9 rounded-xl bg-status-warn/10 border border-status-warn/25 flex items-center justify-center text-sm font-bold text-status-warn shrink-0">
                            {a.tap_number}
                        </span>
                        <div className="w-9 h-9 rounded-lg overflow-hidden bg-secondary/50 shrink-0">
                            {a.image_url ? (
                                <img src={a.image_url} alt="" className="w-full h-full object-cover" loading="lazy" />
                            ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                    <Package className="w-4 h-4 text-muted-foreground/40" />
                                </div>
                            )}
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-foreground truncate">{a.name}</p>
                            <p className="text-[11px] text-muted-foreground truncate">
                                Hahn {a.tap_number}{a.manufacturer ? ` · ${a.manufacturer}` : ''}
                            </p>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}