import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Check, ArrowDownToLine, Wand2 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';

const euro = (value) => `${(Number(value) || 0).toFixed(2)} €`;
const num = (value) => Number(value) || 0;

const standZeit = (iso) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return format(parseISO(iso), 'HH:mm');
};

const EMPTY_ZUORDNUNG = { ec_sparkasse: 0, voucher: 0, invoice: 0, own_consumption: 0 };

/**
 * Vorbelegung aus dem flatpay-Bestellbericht (Entity PosTagesumsatz).
 * Rendert nur, wenn für den gewählten Geschäftstag ein Datensatz existiert.
 *
 * flatpay wirft Gutschein, EC-Sparkasse, Rechnung und Eigenbedarf gemeinsam unter
 * "Andere Bezahlart" in einen Topf (other_total). Der Bericht sagt nicht, wie sich
 * dieser Topf aufteilt — die Aufteilung kommt von Hand bzw. aus der App, und der
 * Abgleich-Chip zeigt, ob beides zusammenpasst.
 */
export default function PosUmsatzVorbelegungCard({ selectedDate, todayRevenue }) {
    const queryClient = useQueryClient();
    const [saving, setSaving] = useState(false);
    const [applied, setApplied] = useState(false);

    const [zuordnung, setZuordnung] = useState(EMPTY_ZUORDNUNG);
    const [editKey, setEditKey] = useState(null);
    const [draft, setDraft] = useState('');
    const seededRef = useRef(null);

    useEffect(() => {
        setApplied(false);
        setEditKey(null);
        setZuordnung(EMPTY_ZUORDNUNG);
        seededRef.current = null;
    }, [selectedDate]);

    const { data: rows = [] } = useQuery({
        queryKey: ['pos-tagesumsatz', selectedDate],
        queryFn: () => base44.entities.PosTagesumsatz.filter({ business_date: selectedDate }),
        enabled: !!selectedDate,
        staleTime: 60 * 1000,
    });

    // Gutschein-Einlösungen des Tages als Startwert
    const { data: redemptions = [], isLoading: redemptionsLoading } = useQuery({
        queryKey: ['voucher-redemptions-pos', selectedDate],
        queryFn: () => base44.entities.VoucherRedemption.filter({ redemption_date: selectedDate }),
        enabled: !!selectedDate,
        staleTime: 60 * 1000,
    });

    const pos = rows[0];
    const voucherSum = redemptions.reduce((sum, r) => sum + num(r.amount), 0);

    // Startwerte einmalig setzen, sobald Bericht und Einlösungen da sind.
    // Gutschein: Wert aus dem Bericht, sonst die Summe der Einlösungen.
    useEffect(() => {
        if (!pos) return;
        if (redemptionsLoading) return;
        const key = `${pos.id}:${selectedDate}`;
        if (seededRef.current === key) return;
        seededRef.current = key;
        setZuordnung({
            ec_sparkasse: num(pos.revenue_ec_sparkasse),
            voucher: num(pos.revenue_voucher) || voucherSum,
            invoice: num(pos.revenue_invoice),
            own_consumption: num(pos.own_consumption),
        });
    }, [pos?.id, selectedDate, redemptionsLoading, voucherSum]);

    if (!pos) return null;

    const otherTotal = num(pos.other_total);
    const zugeordnet =
        num(zuordnung.ec_sparkasse) + num(zuordnung.voucher) + num(zuordnung.invoice) + num(zuordnung.own_consumption);
    const differenz = zugeordnet - otherTotal;
    const passt = Math.abs(differenz) < 0.005;

    const startEdit = (key) => {
        setEditKey(key);
        setDraft(num(zuordnung[key]).toFixed(2));
    };

    const commitEdit = () => {
        if (!editKey) return;
        const parsed = Number(String(draft).replace(',', '.'));
        const value = Number.isFinite(parsed) ? Math.max(0, Math.round(parsed * 100) / 100) : 0;
        setZuordnung((prev) => ({ ...prev, [editKey]: value }));
        setEditKey(null);
        setDraft('');
    };

    const restAlsEigenbedarf = () => {
        const rest = Math.max(
            0,
            otherTotal - (num(zuordnung.ec_sparkasse) + num(zuordnung.voucher) + num(zuordnung.invoice))
        );
        setZuordnung((prev) => ({ ...prev, own_consumption: Math.round(rest * 100) / 100 }));
    };

    const handleUebernehmen = async () => {
        setSaving(true);
        const cash = num(pos.revenue_cash);
        const ec = num(pos.revenue_ec) + num(zuordnung.ec_sparkasse);
        const voucher = num(zuordnung.voucher);
        // other_total ist nur der flatpay-Topf, keine Buchungsgröße.
        const external = num(zuordnung.invoice);
        const own = num(zuordnung.own_consumption);
        const payload = {
            revenue_cash: cash,
            revenue_ec: ec,
            revenue_voucher: voucher,
            revenue_external: external,
            own_consumption: own,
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

    const zeilen = [
        { key: 'cash', label: 'Bar', value: num(pos.revenue_cash) },
        { key: 'ec', label: 'Karte', value: num(pos.revenue_ec) },
        { key: 'ec_sparkasse', label: 'EC-Sparkasse', editable: true },
        { key: 'voucher', label: 'Gutschein', editable: true },
        { key: 'invoice', label: 'Auf Rechnung', editable: true },
        { key: 'own_consumption', label: 'Eigenbedarf', hint: 'kein Umsatz', editable: true },
    ];

    return (
        <Card className="bg-card border-border/50">
            <CardContent className="p-4 space-y-3">
                <div>
                    <p className="text-sm font-semibold text-foreground">Vorbelegt aus flatpay-Bestellbericht</p>
                    {meta && <p className="text-xs text-muted-foreground mt-0.5">{meta}</p>}
                </div>

                {/* Quellzeile: der Topf, den flatpay liefert */}
                <div className="flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2">
                    <span className="text-[11.5px] text-muted-foreground">Andere Bezahlart laut flatpay</span>
                    <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-muted-foreground tabular-nums">
                            {euro(otherTotal)}
                        </span>
                        <span
                            className={
                                passt
                                    ? 'chip bg-status-ok/15 text-status-ok'
                                    : 'chip bg-status-warn/15 text-status-warn'
                            }
                        >
                            {passt
                                ? 'zugeteilt'
                                : differenz < 0
                                    ? `noch ${euro(Math.abs(differenz))} offen`
                                    : `${euro(differenz)} zu viel`}
                        </span>
                    </div>
                </div>

                <div className="grid grid-cols-3 gap-x-2 gap-y-3">
                    {zeilen.map((z) => (
                        <div key={z.key}>
                            <p className="text-[11px] text-muted-foreground">
                                {z.label}
                                {z.hint && <span className="text-muted-foreground/70"> · {z.hint}</span>}
                            </p>
                            {z.editable ? (
                                editKey === z.key ? (
                                    <input
                                        autoFocus
                                        type="text"
                                        inputMode="decimal"
                                        value={draft}
                                        onChange={(e) => setDraft(e.target.value)}
                                        onBlur={commitEdit}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') commitEdit();
                                            if (e.key === 'Escape') {
                                                setEditKey(null);
                                                setDraft('');
                                            }
                                        }}
                                        className="w-full h-7 px-1 rounded-md bg-secondary border border-primary/50 text-sm font-semibold text-foreground tabular-nums focus:outline-none"
                                    />
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => startEdit(z.key)}
                                        className="text-sm font-semibold text-foreground tabular-nums border-b border-dashed border-border/70 hover:border-primary transition-colors"
                                    >
                                        {euro(zuordnung[z.key])}
                                    </button>
                                )
                            ) : (
                                <p className="text-sm font-semibold text-foreground tabular-nums">{euro(z.value)}</p>
                            )}
                            {z.key === 'voucher' && redemptions.length > 0 && (
                                <p className="text-[10px] text-muted-foreground mt-0.5">
                                    aus {redemptions.length} {redemptions.length === 1 ? 'Einlösung' : 'Einlösungen'}
                                </p>
                            )}
                        </div>
                    ))}
                </div>

                <div className={otherTotal > 0 ? 'flex gap-2' : ''}>
                    <Button
                        size="sm"
                        className={otherTotal > 0 ? 'flex-1' : 'w-full'}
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
                    {otherTotal > 0 && (
                        <Button size="sm" variant="secondary" className="flex-1" onClick={restAlsEigenbedarf}>
                            <Wand2 className="w-4 h-4" /> Rest als Eigenbedarf
                        </Button>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}