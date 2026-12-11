import React, { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { AlertCircle, Gift } from 'lucide-react';
import { splitEvenly, tipsFromPercentage, round2 } from '@/lib/tips';

const QUICK_RATES = [8, 9, 10];

/**
 * Trinkgeld = Gesamtumsatz des Tages × Prozentsatz, verteilt auf die anwesenden Personen.
 * Der Prozentsatz wird pro Tag in TipDistribution.tip_percentage gespeichert.
 */
export default function TipCalculator({
    open,
    onOpenChange,
    date,
    revenue = 0,
    staffCount = 0,
    people = [],
    existing = null,
    onSuccess,
}) {
    const queryClient = useQueryClient();
    const [tipPercentage, setTipPercentage] = useState('8');

    const peopleCount = people.length || staffCount || 0;

    useEffect(() => {
        if (!open) return;
        setTipPercentage(existing?.tip_percentage ? String(existing.tip_percentage) : '8');
    }, [open, existing]);

    const calculation = useMemo(() => {
        const percentage = parseFloat(tipPercentage) || 0;
        const totalTips = tipsFromPercentage(revenue, percentage);
        return {
            percentage,
            totalTips,
            perPerson: peopleCount > 0 ? round2(totalTips / peopleCount) : null,
            peopleCount,
            details: splitEvenly(totalTips, people),
        };
    }, [tipPercentage, revenue, people, peopleCount]);

    const mutation = useMutation({
        mutationFn: async () => {
            const payload = {
                date,
                total_revenue: revenue,
                tip_percentage: calculation.percentage,
                total_tips: calculation.totalTips,
                employee_count: calculation.peopleCount,
                tip_per_person: calculation.perPerson || 0,
                distribution_details: calculation.details,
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
        if (revenue <= 0) return;
        mutation.mutate();
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="bg-card border-border">
                <DialogHeader>
                    <DialogTitle className="text-foreground">Trinkgeld verteilen</DialogTitle>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    {revenue <= 0 ? (
                        <Alert className="bg-status-warn/10 border-status-warn/40">
                            <AlertCircle className="h-4 w-4 text-status-warn" />
                            <AlertDescription className="text-status-warn text-sm">
                                <p className="font-semibold">Kein Tagesumsatz erfasst</p>
                                <p className="text-xs mt-1">
                                    Bitte zuerst den Z-Abschlag für diesen Tag erfassen — die Berechnung
                                    braucht den Gesamtumsatz.
                                </p>
                            </AlertDescription>
                        </Alert>
                    ) : (
                        <>
                            <div>
                                <Label htmlFor="percentage" className="text-foreground/75">Trinkgeld in % vom Umsatz</Label>
                                <div className="flex gap-2 mt-1">
                                    <Input
                                        id="percentage"
                                        type="number"
                                        step="0.1"
                                        min="0"
                                        max="100"
                                        value={tipPercentage}
                                        onChange={(e) => setTipPercentage(e.target.value)}
                                        className="bg-secondary border-border/70 text-foreground"
                                    />
                                    {QUICK_RATES.map(rate => (
                                        <Button
                                            key={rate}
                                            type="button"
                                            variant={String(rate) === tipPercentage ? 'default' : 'outline'}
                                            size="sm"
                                            onClick={() => setTipPercentage(String(rate))}
                                            className="px-3"
                                        >
                                            {rate} %
                                        </Button>
                                    ))}
                                </div>
                            </div>

                            <Alert className="bg-primary/20 border-primary">
                                <Gift className="h-4 w-4 text-primary" />
                                <AlertDescription className="text-primary">
                                    <div className="font-semibold mb-2">Verteilung</div>
                                    <div className="text-sm space-y-1">
                                        <p>
                                            {calculation.percentage} % von {revenue.toFixed(2)} € =
                                            {' '}<span className="font-bold">{calculation.totalTips.toFixed(2)} €</span>
                                        </p>
                                        <p>Personen: {calculation.peopleCount}</p>
                                        <p className="border-t border-primary pt-1 mt-1">
                                            Pro Person: <span className="font-bold text-lg">
                                                {calculation.perPerson != null ? `${calculation.perPerson.toFixed(2)} €` : '—'}
                                            </span>
                                        </p>
                                    </div>
                                </AlertDescription>
                            </Alert>

                            {calculation.details.length > 0 && (
                                <div className="space-y-1 max-h-40 overflow-y-auto">
                                    {calculation.details.map(detail => (
                                        <div key={detail.employee_id} className="flex items-center justify-between text-sm">
                                            <span className="text-foreground">{detail.employee_name}</span>
                                            <span className="font-medium text-primary">{detail.tip_amount.toFixed(2)} €</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {calculation.peopleCount === 0 && (
                                <p className="text-xs text-status-warn">
                                    Keine gestempelten Personen für diesen Tag — die Verteilung kann nicht zugeordnet werden.
                                </p>
                            )}
                        </>
                    )}

                    <div className="flex gap-2 pt-4">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="flex-1">
                            Abbrechen
                        </Button>
                        <Button
                            type="submit"
                            disabled={mutation.isPending || revenue <= 0}
                            className="flex-1"
                        >
                            {mutation.isPending ? 'Wird gespeichert...' : 'Speichern'}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}