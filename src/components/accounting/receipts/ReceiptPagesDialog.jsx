import React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ExternalLink, FileText } from 'lucide-react';

/** Alle Seiten eines gespeicherten Belegs ansehen. */
export default function ReceiptPagesDialog({ open, onClose, receipt, extraPages = [] }) {
    if (!receipt) return null;

    const pages = [
        { url: receipt.file_url, name: 'Seite 1' },
        ...extraPages.map((doc, index) => ({ url: doc.file_url, name: doc.name || `Seite ${index + 2}` })),
    ].filter(p => p.url);

    return (
        <Dialog open={open} onOpenChange={o => !o && onClose()}>
            <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{receipt.supplier_name || 'Beleg'} · {pages.length} Seiten</DialogTitle>
                </DialogHeader>
                <div className="space-y-2 py-1">
                    {pages.map((page, index) => (
                        <a key={`${page.url}-${index}`} href={page.url} target="_blank" rel="noopener noreferrer"
                            className="flex items-center gap-3 px-2 py-2 rounded-xl border border-border/50 hover:border-border transition-colors">
                            <div className="w-10 h-12 rounded-lg border border-border/40 bg-secondary/30 overflow-hidden flex items-center justify-center shrink-0">
                                {page.url.toLowerCase().endsWith('.pdf')
                                    ? <FileText className="w-4 h-4 text-primary" />
                                    : <img src={page.url} alt={page.name} className="w-full h-full object-cover" />}
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-foreground truncate">{page.name}</p>
                                <p className="text-[11px] text-muted-foreground">Seite {index + 1} von {pages.length}</p>
                            </div>
                            <ExternalLink className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        </a>
                    ))}
                </div>
            </DialogContent>
        </Dialog>
    );
}