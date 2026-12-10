import React from 'react';
import { Button } from '@/components/ui/button';
import { Plus, X, Sparkles, FileText } from 'lucide-react';

const isPdf = url => !!url?.toLowerCase().endsWith('.pdf');

/**
 * Seiten eines Belegs vor dem Auslesen: Miniaturen mit Entfernen,
 * darunter "Weitere Seite" und "Auslesen".
 */
export default function ReceiptPages({ pages, onAdd, onRemove, onExtract, busy }) {
    return (
        <div className="space-y-3 py-1">
            <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-foreground">
                    {pages.length === 1 ? '1 Seite' : `${pages.length} Seiten`}
                </p>
                <p className="text-[11px] text-muted-foreground">Alle Seiten desselben Belegs sammeln</p>
            </div>

            <div className="grid grid-cols-3 gap-2">
                {pages.map((page, index) => (
                    <div key={`${page.url}-${index}`} className="relative">
                        <div className="aspect-[3/4] rounded-xl border border-border/50 bg-secondary/20 overflow-hidden flex items-center justify-center">
                            {isPdf(page.url)
                                ? <FileText className="w-6 h-6 text-primary" />
                                : <img src={page.url} alt={`Seite ${index + 1}`} className="w-full h-full object-cover" />}
                        </div>
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-background/85 backdrop-blur text-[10px] font-semibold text-foreground">
                            {index + 1}
                        </span>
                        <button type="button" onClick={() => onRemove(index)}
                            aria-label={`Seite ${index + 1} entfernen`}
                            className="absolute -top-1.5 -right-1.5 w-6 h-6 min-w-0 min-h-0 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow">
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                ))}
            </div>

            <Button variant="outline" onClick={onAdd} disabled={busy}
                className="w-full h-10 gap-1.5">
                <Plus className="w-4 h-4" /> Weitere Seite
            </Button>

            <Button onClick={onExtract} disabled={busy || pages.length === 0}
                className="w-full h-10 gap-1.5 bg-status-warn/70 hover:bg-status-warn/70 text-white">
                <Sparkles className="w-4 h-4" /> Auslesen
            </Button>
        </div>
    );
}