import React, { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertCircle, Gift } from 'lucide-react';
import { splitEvenly } from '@/lib/tips';

/**
 * Verteilt das echte Trinkgeld des Tages (DailyRevenue.revenue_tips) gleichmäßig
 * auf die gestempelten Personen. Ohne erfasstes Trinkgeld wird nichts geschätzt.
 */
export default function TipCalculator({
    open,
    onOpenChange,
    date,
    revenue = 0,
    revenueTips = null,
    staffCount = 0,
    people = [],
    existing = null,
    onSuccess,
}) {
    const queryClient = useQueryClient();
    const [tipPercentage, setTipPercentage] = useState('');

    const hasTips = typeof revenueTips === 'number' && revenueTips > 0;
    const peopleCount = people.length || staffCount || 0;

    // Prozentsatz ist nur eine Information — nie Grundlage der Auszahlung.
    useEffect(() => {
        if (!open) return;
        setTipPercentage(hasTips && revenue > 0 ? ((revenueTips / revenue) * 100).toFixed(1) : '');
    }, [open, hasTips, revenueTips, revenue]);

    const calculation = useMemo(() => ({
        totalTips: hasTips ? revenueTips : null,
        tipPerPerson: hasTips && peopleCount > 0 ? revenueTips / peopleCount : null,
        peopleCount,
    }), [hasTips, revenueTips, peopleCount]);

    const mutation = useMutation({
        mutationFn: async () => {
            const payload = {
                date,
                total_revenue: revenue,
                tip_percentage: parseFloat(tipPercentage) || 0,
                total_tips: revenueTips,
                employee_count: peopleCount,
                tip_per_person: calculation.tipPerPerson || 0,
                distribution_details: splitEvenly(revenueTips, people),
            };
            if (existing?.id) await base44.entities.TipDistribution.update(existing.id, payload);
            else await base44.entities.TipDistribution.create(payload);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['tip-distributions'] });
            onOpenChange(false);
            onSuccess?.();
        },
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!hasTips) return;
        mutation.mutate();
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="bg-card border-border">
                <DialogHeader>
                    <DialogTitle className="text-foreground">Trinkgeld verteilen</DialogTitle>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    {!hasTips ? (
                        <Alert className="bg-status-warn/10 border-status-warn/40">
                            <AlertCircle className="h-4 w-4 text-status-warn" />
                            <AlertDescription className="text-status-warn text-sm">
                                <p className="font-semibold">Trinkgeld nicht erfasst</p>
                                <p className="text-xs mt-1">
                                    Für diesen Tag liegt kein EC-Trinkgeld aus dem Kassenbericht vor.
                                    Es wird nichts geschätzt — bitte zuerst den Z-Abschlag mit Trinkgeld erfassen.
                                </p>
                            </AlertDescription>
                        </Alert>
                    ) : (
                        <>
                            <Alert className="bg-primary/20 border-primary">
                                <Gift className="h-4 w-4 text-primary" />
                                <AlertDescription className="text-primary">
                                    <div className="font-semibold mb-2">Verteilung</div>
                                    <div className="text-sm space-y-1">
                                        <p>Trinkgeld (Kassenbericht): <span className="font-bold">{calculation.totalTips.toFixed(2)} €</span></p>
                                        <p>Personen: {calculation.peopleCount}</p>
                                        <p className="border-t border-primary pt-1 mt-1">
                                            Pro Person: <span className="font-bold text-lg">
                                                {calculation.tipPerPerson != null ? `${calculation.tipPerPerson.toFixed(2)} €` : '—'}
                                            </span>
                                        </p>
                                    </div>
                                </AlertDescription>
                            </Alert>

                            <div>
                                <Label htmlFor="percentage" className="text-foreground/75">Trinkgeldquote (%) — nur Information</Label>
                                <Input
                                    id="percentage"
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    max="100"
                                    value={tipPercentage}
                                    onChange={(e) => setTipPercentage(e.target.value)}
                                    className="bg-secondary border-border/70 text-foreground mt-1"
                                />
                                <p className="text-xs text-muted-foreground mt-1">
                                    Beeinflusst die Auszahlung nicht — ausgezahlt wird ausschließlich das erfasste Trinkgeld.
                                </p>
                            </div>
                        </>
                    )}

                    <div className="flex gap-2 pt-4">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            className="flex-1"
                        >
                            {hasTips ? 'Abbrechen' : 'Schließen'}
                        </Button>
                        {hasTips && (
                            <Button
                                type="submit"
                                disabled={mutation.isPending || !calculation.tipPerPerson}
                                className="flex-1"
                            >
                                {mutation.isPending ? 'Wird gespeichert...' : 'Speichern'}
                            </Button>
                        )}
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}