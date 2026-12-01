import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Check, ArrowDownToLine } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';

const euro = (value) => `${(Number(value) || 0).toFixed(2)} €`;

const standZeit = (iso) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return format(parseISO(iso), 'HH:mm');
};

/**
 * Vorbelegung aus dem flatpay-Bestellbericht (Entity PosTagesumsatz).
 * Rendert nur, wenn für den gewählten Geschäftstag ein Datensatz existiert.
 */
export default function PosUmsatzVorbelegungCard({ selectedDate, todayRevenue }) {
    const queryClient = useQueryClient();
    const [saving, setSaving] = useState(false);
    const [applied, setApplied] = useState(false);

    useEffect(() => {
        setApplied(false);
    }, [selectedDate]);

    const { data: rows = [] } = useQuery({
        queryKey: ['pos-tagesumsatz', selectedDate],
        queryFn: () => base44.entities.PosTagesumsatz.filter({ business_date: selectedDate }),
        enabled: !!selectedDate,
        staleTime: 60 * 1000,
    });

    const pos = rows[0];
    if (!pos) return null;

    const handleUebernehmen = async () => {
        setSaving(true);
        const cash = Number(pos.revenue_cash) || 0;
        const ec = (Number(pos.revenue_ec) || 0) + (Number(pos.revenue_ec_sparkasse) || 0);
        const voucher = Number(pos.revenue_voucher) || 0;
        const external = (Number(pos.revenue_invoice) || 0) + (Number(pos.revenue_other) || 0);
        const payload = {
            revenue_cash: cash,
            revenue_ec: ec,
            revenue_voucher: voucher,
            revenue_external: external,
            own_consumption: Number(pos.own_consumption) || 0,
            revenue: cash + ec + voucher + external,
        };

        try {
            if (todayRevenue?.id) {
                await base44.entities.DailyRevenue.update(todayRevenue.id, payload);
            } else {
                await base44.entities.DailyRevenue.create({ date: selectedDate, ...payload });
            }
            queryClient.invalidateQueries({ queryKey: ['daily-revenues'] });
            queryClient.invalidateQueries({ queryKey: ['pos-tagesumsatz'] });
            setApplied(true);
            toast.success('Vorbelegung übernommen');
        } catch (err) {
            toast.error('Übernahme fehlgeschlagen');
        } finally {
            setSaving(false);
        }
    };

    const time = standZeit(pos.imported_at);
    const meta = [time ? `Stand ${time}` : null, pos.order_count != null ? `${pos.order_count} Bons` : null]
        .filter(Boolean)
        .join(' · ');

    const werte = [
        { label: 'Bar', value: pos.revenue_cash },
        { label: 'Karte', value: pos.revenue_ec },
        { label: 'EC-Sparkasse', value: pos.revenue_ec_sparkasse },
        { label: 'Gutschein', value: pos.revenue_voucher },
        { label: 'Auf Rechnung', value: pos.revenue_invoice },
        { label: 'Eigenbedarf', hint: 'kein Umsatz', value: pos.own_consumption },
    ];

    return (
        <Card className="bg-card border-border/50">
            <CardContent className="p-4 space-y-3">
                <div>
                    <p className="text-sm font-semibold text-foreground">Vorbelegt aus flatpay-Bestellbericht</p>
                    {meta && <p className="text-xs text-muted-foreground mt-0.5">{meta}</p>}
                </div>

                <div className="grid grid-cols-3 gap-x-2 gap-y-3">
                    {werte.map((w) => (
                        <div key={w.label}>
                            <p className="text-[11px] text-muted-foreground">
                                {w.label}
                                {w.hint && <span className="text-muted-foreground/70"> · {w.hint}</span>}
                            </p>
                            <p className="text-sm font-semibold text-foreground tabular-nums">{euro(w.value)}</p>
                        </div>
                    ))}
                </div>

                <Button
                    size="sm"
                    className="w-full"
                    onClick={handleUebernehmen}
                    disabled={saving || applied}
                >
                    {applied ? (
                        <>
                            <Check className="w-4 h-4" /> Übernommen ✓
                        </>
                    ) : (
                        <>
                            <ArrowDownToLine className="w-4 h-4" /> In Tagesabrechnung übernehmen
                        </>
                    )}
                </Button>
            </CardContent>
        </Card>
    );
}