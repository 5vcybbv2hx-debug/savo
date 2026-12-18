import React, { useMemo, useState } from 'react';
import { Link2, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

export default function ArticleAssignDialog({ line, articles = [], onClose, onPick }) {
    const [search, setSearch] = useState('');

    const query = search.trim().toLowerCase();
    const results = useMemo(() => {
        if (!query) return articles.slice(0, 20);
        return articles
            .filter(article => `${article.name || ''} ${article.manufacturer || ''}`.toLowerCase().includes(query))
            .slice(0, 20);
    }, [articles, query]);

    return (
        <Dialog open={!!line} onOpenChange={open => { if (!open) { setSearch(''); onClose(); } }}>
            <DialogContent className="sm:max-w-md max-h-[85vh] overflow-hidden flex flex-col">
                <DialogHeader>
                    <DialogTitle>Artikel zuordnen</DialogTitle>
                </DialogHeader>

                <p className="text-[12px] text-muted-foreground -mt-2 truncate">
                    {line?.description || 'Position'}
                    {line?.supplier_name ? ` · ${line.supplier_name}` : ''}
                </p>

                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                    <input
                        autoFocus
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                        placeholder="Artikelstamm durchsuchen…"
                        className="w-full h-10 pl-9 pr-3 rounded-xl bg-secondary/50 border border-border text-[13.5px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50"
                    />
                </div>

                <div className="flex-1 overflow-y-auto -mx-1 px-1 space-y-1">
                    {results.length === 0 ? (
                        <p className="py-8 text-center text-[12px] text-muted-foreground">Kein Artikel gefunden</p>
                    ) : results.map(article => (
                        <button
                            key={article.id}
                            onClick={() => { onPick(article); setSearch(''); }}
                            className="w-full flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-left hover:border-primary/40"
                        >
                            <Link2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <span className="min-w-0 flex-1">
                                <span className="block text-[13.5px] text-foreground truncate">{article.name}</span>
                                {article.manufacturer && (
                                    <span className="block text-[11px] text-muted-foreground truncate">{article.manufacturer}</span>
                                )}
                            </span>
                        </button>
                    ))}
                </div>

                <Button variant="outline" onClick={() => { setSearch(''); onClose(); }}>Abbrechen</Button>
            </DialogContent>
        </Dialog>
    );
}