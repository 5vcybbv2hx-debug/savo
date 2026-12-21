import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { usePermissions } from '@/components/auth/usePermissions';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Wallet, Plus, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import CashBagEditor from './CashBagEditor';
import CashBagHistory from './CashBagHistory';
import { DEFAULT_TARGET, emptyCounts, bagTotal, round2, fmtEUR, fmtSigned, diffClass, kassenAbgabe, fehlbetrag, sollNachLohn } from './cashBagDenoms';
import { loadWorkedEmployees, bagLabelFor } from './cashBagBags';
import { buildWageSuggestions, normLabel } from './cashBagWage';
import { usePayroll } from '@/lib/payroll';
import CashBagDeficitStats from './CashBagDeficitStats';
import { checkDeficitAlert } from './cashBagDeficit';

const asArray = (res) => (Array.isArray(res) ? res : (res?.items ?? []));

const toDraft = (bag) => ({
    key: bag.id,
    id: bag.id,
    bag_label: bag.bag_label || '',
    counts: { ...emptyCounts(), ...(bag.counts || {}) },
    target_total: bag.target_total ?? DEFAULT_TARGET,
    lohn_entnommen: bag.lohn_entnommen ?? 0,
    notes: bag.notes || '',
});

/**
 * Karte „Geldbeutel zählen" im Tagesabschluss.
 * Je Beutel Stückelung erfassen, Soll gegen Ist, Differenz je Beutel und in Summe.
 */
export default function CashBagCountCard({ date, dailyRevenueId, cashRevenue = 0 }) {
    const queryClient = useQueryClient();
    const permissions = usePermissions();
    const [drafts, setDrafts] = useState([]);
    const [worked, setWorked] = useState([]);
    const [savingKey, setSavingKey] = useState(null);
    const seeded = useRef(false);
    const newKey = useRef(0);
    const { getRate } = usePayroll();

    const { data: bags = [], isFetched } = useQuery({
        queryKey: ['cash-bag-counts', date],
        queryFn: async () => asArray(await base44.entities.CashBagCount.filter(
            { date },
            { sort: 'created_date', limit: 100 }
        )),
        enabled: !!date,
        staleTime: 60 * 1000,
    });

    // Einmal pro Tag (Karte wird je Datum neu aufgebaut) aus dem Bestand befüllen
    // und je gearbeiteter Person automatisch einen Beutel anlegen.
    useEffect(() => {
        if (!isFetched || seeded.current || !date) return;
        seeded.current = true;

        (async () => {
            let list = bags;
            try {
                const workedEmployees = await loadWorkedEmployees(date);
                setWorked(workedEmployees);
                const known = new Set(bags.map((bag) => (bag.bag_label || '').trim().toLowerCase()));
                const missing = [];
                workedEmployees.forEach((employee) => {
                    const label = bagLabelFor(employee);
                    if (!label || known.has(label.toLowerCase())) return;
                    known.add(label.toLowerCase());
                    missing.push({
                        date,
                        bag_label: label,
                        counts: emptyCounts(),
                        total: 0,
                        target_total: DEFAULT_TARGET,
                        difference: 0,
                        daily_revenue_id: dailyRevenueId || undefined,
                    });
                });
                if (missing.length > 0) {
                    const created = await base44.entities.CashBagCount.bulkCreate(missing);
                    list = [...bags, ...asArray(created)];
                    queryClient.invalidateQueries({ queryKey: ['cash-bag-counts', date] });
                }
            } catch (error) {
                // Autoanlage darf das Zählen nicht blockieren
            }
            setDrafts(list.map(toDraft));
        })();
    }, [isFetched, bags, date, dailyRevenueId, queryClient]);

    const refreshHistory = () => queryClient.invalidateQueries({ queryKey: ['cash-bag-history'] });

    // Tageslohn je Beutel als Vorschlag für „Lohn entnommen".
    const wageByLabel = useMemo(() => buildWageSuggestions(worked, getRate, date), [worked, getRate, date]);

    const patch = (key, changes) => setDrafts((prev) => prev.map((d) => (d.key === key ? { ...d, ...changes } : d)));

    const addBag = () => {
        newKey.current += 1;
        setDrafts((prev) => [...prev, {
            key: `new-${newKey.current}`,
            id: null,
            bag_label: `Beutel ${prev.length + 1}`,
            counts: emptyCounts(),
            target_total: DEFAULT_TARGET,
            lohn_entnommen: 0,
            notes: '',
        }]);
    };

    const save = async (draft) => {
        const total = bagTotal(draft.counts);
        const target = round2(Number(draft.target_total) || 0);
        const lohn = round2(Number(draft.lohn_entnommen) || 0);
        const soll = sollNachLohn(target, lohn);
        const payload = {
            date,
            bag_label: (draft.bag_label || '').trim() || 'Beutel',
            counts: draft.counts,
            total,
            target_total: target,
            lohn_entnommen: lohn,
            difference: round2(total - soll),
            notes: draft.notes || '',
            counted_by_id: permissions.employeeId || undefined,
            counted_by_name: permissions.employeeName || permissions.employee?.name || undefined,
            daily_revenue_id: dailyRevenueId || undefined,
        };

        setSavingKey(draft.key);
        try {
            let savedId = draft.id;
            if (draft.id) {
                await base44.entities.CashBagCount.update(draft.id, payload);
            } else {
                const created = await base44.entities.CashBagCount.create(payload);
                savedId = created.id;
                patch(draft.key, { id: created.id, key: created.id });
            }
            toast.success('Geldbeutel gespeichert');
            refreshHistory();
            queryClient.invalidateQueries({ queryKey: ['cash-bag-deficits'] });
            if (payload.difference < 0) {
                try {
                    await checkDeficitAlert({
                        bagId: savedId,
                        date,
                        label: payload.bag_label,
                        amount: Math.abs(payload.difference),
                        countedByName: payload.counted_by_name,
                    });
                } catch (error) {
                    // Hinweis darf das Speichern nicht blockieren
                }
            }
        } catch (error) {
            toast.error('Geldbeutel konnte nicht gespeichert werden');
        } finally {
            setSavingKey(null);
        }
    };

    const remove = async (draft) => {
        if (!window.confirm(`${draft.bag_label || 'Beutel'} wirklich löschen?`)) return;
        setSavingKey(draft.key);
        try {
            if (draft.id) await base44.entities.CashBagCount.delete(draft.id);
            setDrafts((prev) => prev.filter((d) => d.key !== draft.key));
            toast.success('Geldbeutel gelöscht');
            refreshHistory();
        } catch (error) {
            toast.error('Geldbeutel konnte nicht gelöscht werden');
        } finally {
            setSavingKey(null);
        }
    };

    const sums = drafts.reduce((acc, draft) => {
        const total = bagTotal(draft.counts);
        const lohn = round2(Number(draft.lohn_entnommen) || 0);
        const soll = sollNachLohn(round2(Number(draft.target_total) || 0), lohn);
        return {
            ist: round2(acc.ist + total),
            soll: round2(acc.soll + soll),
            lohn: round2(acc.lohn + lohn),
            diff: round2(acc.diff + (total - soll)),
            abgabe: round2(acc.abgabe + kassenAbgabe(total, soll)),
            fehl: round2(acc.fehl + (total > 0 ? fehlbetrag(total, soll) : 0)),
        };
    }, { ist: 0, soll: 0, lohn: 0, diff: 0, abgabe: 0, fehl: 0 });

    // Überschuss bis zur Höhe des Barumsatzes = Bargeld-Trinkgeld bzw. Umsatz,
    // alles darüber ist ungeklärt (nur Vermerk, keine Buchung).
    const ungeklaert = round2(Math.max(0, sums.abgabe - (Number(cashRevenue) || 0)));

    return (
        <Card className="border-border bg-card">
            <CardContent className="px-4 py-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                        <Wallet className="w-4 h-4 text-primary shrink-0" />
                        <p className="text-sm font-semibold text-foreground">Geldbeutel zählen</p>
                    </div>
                    <Button size="sm" variant="outline" className="h-9 gap-1.5 shrink-0" onClick={addBag}>
                        <Plus className="w-3.5 h-3.5" /> Geldbeutel hinzufügen
                    </Button>
                </div>

                <p className="text-[11px] text-muted-foreground">
                    Gezählt wird der komplette Beutel inkl. Wechselgeld. Soll je Beutel: {fmtEUR(DEFAULT_TARGET)}.
                    Bar ausbezahlter Lohn senkt das Soll des Beutels.
                </p>

                {!isFetched && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Lade Beutel…
                    </div>
                )}

                {isFetched && drafts.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                        Noch kein Beutel erfasst. Soll je Beutel: {fmtEUR(DEFAULT_TARGET)}.
                    </p>
                )}

                {drafts.map((draft, index) => (
                    <CashBagEditor
                        key={draft.key}
                        draft={draft}
                        index={index}
                        saving={savingKey === draft.key}
                        wageSuggestion={wageByLabel.get(normLabel(draft.bag_label)) || null}
                        onChange={(changes) => patch(draft.key, changes)}
                        onSave={() => save(draft)}
                        onDelete={() => remove(draft)}
                    />
                ))}

                {drafts.length > 0 && (
                    <div className="rounded-xl border border-border bg-surface p-3 space-y-1">
                        {drafts.map((draft, index) => {
                            const total = bagTotal(draft.counts);
                            const lohn = round2(Number(draft.lohn_entnommen) || 0);
                            const soll = sollNachLohn(round2(Number(draft.target_total) || 0), lohn);
                            const diff = round2(total - soll);
                            return (
                                <div key={draft.key} className="flex items-center gap-2 text-[12px]">
                                    <span className="truncate text-muted-foreground min-w-0">
                                        {draft.bag_label || `Beutel ${index + 1}`}
                                        {lohn > 0 ? ` · Lohn −${fmtEUR(lohn)}` : ''}
                                    </span>
                                    <span className="ml-auto shrink-0 tabular-nums text-foreground">{fmtEUR(total)}</span>
                                    <span className="w-[70px] shrink-0 text-right tabular-nums text-muted-foreground">{fmtEUR(soll)}</span>
                                    <span className={cn('w-[78px] shrink-0 text-right font-bold tabular-nums', diffClass(diff))}>
                                        {fmtSigned(diff)}
                                    </span>
                                </div>
                            );
                        })}

                        <div className="mt-1.5 pt-1.5 border-t border-border space-y-1">
                            <div className="flex items-center justify-between text-[13px]">
                                <span className="font-semibold text-foreground">Summe Ist ({drafts.length} Beutel)</span>
                                <span className="font-bold tabular-nums text-foreground">{fmtEUR(sums.ist)}</span>
                            </div>
                            {sums.lohn > 0 && (
                                <div className="flex items-center justify-between text-[13px]">
                                    <span className="text-muted-foreground">Lohn entnommen gesamt</span>
                                    <span className="font-semibold tabular-nums text-foreground">− {fmtEUR(sums.lohn)}</span>
                                </div>
                            )}
                            <div className="flex items-center justify-between text-[13px]">
                                <span className="text-muted-foreground">Summe Soll (nach Lohn)</span>
                                <span className="font-semibold tabular-nums text-foreground">{fmtEUR(sums.soll)}</span>
                            </div>
                            <div className="flex items-center justify-between text-[13px]">
                                <span className="text-muted-foreground">Summe Differenz</span>
                                <span className={cn('font-bold tabular-nums', diffClass(sums.diff))}>{fmtSigned(sums.diff)}</span>
                            </div>
                            {sums.abgabe > 0 && (
                                <div className="flex items-center justify-between text-[13px]">
                                    <span className="text-muted-foreground">abzugeben an Kasse</span>
                                    <span className="font-bold tabular-nums text-status-ok">{fmtEUR(sums.abgabe)}</span>
                                </div>
                            )}
                            {sums.fehl > 0 && (
                                <div className="flex items-center justify-between text-[13px]">
                                    <span className="text-muted-foreground">Fehlbeträge gesamt</span>
                                    <span className="font-bold tabular-nums text-status-danger">{fmtEUR(sums.fehl)}</span>
                                </div>
                            )}
                            {ungeklaert > 0 && (
                                <div className="flex items-center justify-between text-[13px]">
                                    <span className="text-muted-foreground">ungeklärter Überschuss gesamt</span>
                                    <span className="font-bold tabular-nums text-status-warn">{fmtEUR(ungeklaert)}</span>
                                </div>
                            )}
                            {sums.abgabe > 0 && (
                                <p className="text-[11px] text-muted-foreground pt-1">
                                    Überschuss bis {fmtEUR(cashRevenue)} (Barumsatz) gilt als Bargeld-Trinkgeld bzw. Umsatz.
                                </p>
                            )}
                        </div>
                    </div>
                )}

                <CashBagDeficitStats />

                <CashBagHistory excludeDate={date} />
            </CardContent>
        </Card>
    );
}