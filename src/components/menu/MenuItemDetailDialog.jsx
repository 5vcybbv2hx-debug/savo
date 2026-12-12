import React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Wine } from "lucide-react";

/**
 * Rein lesende Detailansicht eines Karten-Getränks.
 * Wird für Mitarbeiter ohne Bearbeitungsrecht gezeigt — keine Schreibaktionen.
 */
export default function MenuItemDetailDialog({ item, open, onClose }) {
    if (!item) return null;

    const allergens = item.allergens_list || [];
    const additives = item.additives || [];

    return (
        <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-start gap-2">
                        <Wine className="w-4 h-4 mt-1 text-status-warn shrink-0" />
                        <span className="flex-1">{item.name}</span>
                    </DialogTitle>
                </DialogHeader>

                <div className="space-y-4">
                    {item.image_url && (
                        <img
                            src={item.image_url}
                            alt={item.name}
                            className="w-full max-h-48 object-cover rounded-xl border border-border"
                        />
                    )}

                    <div className="flex items-baseline justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {item.category && <Badge variant="secondary" className="text-[10px]">{item.category}</Badge>}
                            {item.subcategory && <Badge variant="outline" className="text-[10px]">{item.subcategory}</Badge>}
                        </div>
                        {item.price != null && (
                            <span className="text-lg font-bold text-status-warn whitespace-nowrap">
                                {parseFloat(item.price).toFixed(2)} €
                            </span>
                        )}
                    </div>

                    {item.description && (
                        <p className="text-sm text-muted-foreground leading-relaxed">{item.description}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        {item.size && <span>{item.size}</span>}
                        {item.alcohol_content != null && item.alcohol_content !== '' && (
                            <span>{item.alcohol_content} % vol</span>
                        )}
                        {item.is_available === false && <span>nicht verfügbar</span>}
                        {item.is_seasonal && <span className="text-status-ok/80">saisonal</span>}
                        {item.is_special && <span className="text-status-warn/80">special</span>}
                    </div>

                    {(allergens.length > 0 || additives.length > 0) && (
                        <div className="rounded-xl border border-border/60 bg-surface p-3 space-y-2">
                            {allergens.length > 0 && (
                                <div>
                                    <p className="text-[10px] font-bold text-status-danger uppercase tracking-wide mb-1">Allergene</p>
                                    <p className="text-xs text-muted-foreground">{allergens.join(' · ')}</p>
                                </div>
                            )}
                            {additives.length > 0 && (
                                <div>
                                    <p className="text-[10px] font-bold text-primary uppercase tracking-wide mb-1">Zusatzstoffe</p>
                                    <p className="text-xs text-muted-foreground">{additives.join(' · ')}</p>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}