import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import Money from '@/components/money/Money';
import { fmtNum } from '@/lib/salesAnalysis';

const priceOf = (row) => (
    row.quantity > 0 ? Math.round((row.revenue / row.quantity) * 100) / 100 : 0
);

/**
 * Sammelliste der Positionen ohne Karten-Zuordnung.
 * Vorschlag je Zeile: Name, Kategorie und Verkaufspreis aus dem Bericht —
 * angelegt wird erst nach Bestätigung.
 */
export default function MissingMenuItemsDialog({ open, onOpenChange, rows }) {
    const [selected, setSelected] = useState(null);
    const [saving, setSaving] = useState(false);
    const queryClient = useQueryClient();

    useEffect(() => { if (open) setSelected(null); }, [open]);

    const allKeys = useMemo(() => rows.map((r) => r.key), [rows]);
    const isSelected = (key) => selected === null || selected.includes(key);
    const chosen = rows.filter((r) => isSelected(r.key));

    const toggle = (key) => setSelected((prev) => {
        const base = prev ?? allKeys;
        return base.includes(key) ? base.filter((k) => k !== key) : [...base, key];
    });

    const create = async () => {
        if (!chosen.length) return;
        setSaving(true);
        try {
            await base44.entities.MenuItem.bulkCreate(chosen.map((r) => ({
                name: r.name,
                category: r.category && r.category !== 'Ohne Kategorie' ? r.category : 'Sonstiges',
                price: priceOf(r),
                is_available: true,
            })));
            await queryClient.invalidateQueries({ queryKey: ['menu-items'] });
            toast.success(`${chosen.length} Menüpunkte angelegt`);
            onOpenChange(false);
        } catch (e) {
            toast.error('Menüpunkte konnten nicht angelegt werden');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Fehlende als Menüpunkte anlegen</DialogTitle>
                </DialogHeader>

                <p className="text-[12px] text-muted-foreground -mt-2">
                    {rows.length} Positionen ohne Karten-Zuordnung. Kategorie und Verkaufspreis sind
                    Vorschläge aus dem Bericht und werden vor dem Anlegen geprüft.
                </p>

                <div className="max-h-[52vh] overflow-y-auto -mx-1 px-1 divide-y divide-border/60">
                    {rows.map((r) => (
                        <label
                            key={r.key}
                            className="flex items-center gap-3 py-2 cursor-pointer"
                        >
                            <input
                                type="checkbox"
                                checked={isSelected(r.key)}
                                onChange={() => toggle(r.key)}
                                className="w-4 h-4 shrink-0 accent-[hsl(var(--primary))]"
                            />
                            <div className="min-w-0 flex-1">
                                <p className="text-[13px] text-foreground truncate">{r.name}</p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                    {r.category} · {fmtNum(r.quantity, 0)} verkauft
                                </p>
                            </div>
                            <span className="text-[12.5px] tabular-nums text-foreground shrink-0">
                                <Money value={priceOf(r)} />
                            </span>
                        </label>
                    ))}
                </div>

                <DialogFooter className="gap-2">
                    <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
                        Abbrechen
                    </Button>
                    <Button onClick={create} disabled={saving || !chosen.length}>
                        {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                        {chosen.length} anlegen
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}