import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { usePermissions } from '@/components/auth/usePermissions';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Wallet, Plus, Loader2, ClipboardCopy, Save } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { usePayroll } from '@/lib/payroll';
import { loadWorkedEmployees, bagLabelFor } from './cashBagBags';
import { round2, fmtEUR, fmtSigned } from './cashBagDenoms';
import {
    DEFAULT_FLOAT,
    roundUpTo5,
    pouchSoll,
    pouchIst,
    pouchDiffClass,
    buildPouchText,
} from './cashPouch';
import CashPouchRow from './CashPouchRow';

const asArray = (res) => (Array.isArray(res) ? res : (res?.items ?? []));

const emptyRow = () => ({
    key: null,
    id: null,
    employee_id: '',
    employee_name: '',
    register_label: '',
    bar_revenue: 0,
    wage_exact: 0,
    wage_paid: 0,
    float_amount: DEFAULT_FLOAT,
    n50: '',
    n20: '',
    n10: '',
    n5: '',
    note: '',
    is_counted: false,
    rate: 0,
});

const toDraft = (pouch) => ({
    ...emptyRow(),
    key: pouch.id,
    id: pouch.id,
    employee_id: pouch.employee_id || '',
    employee_name: pouch.employee_name || '',
    register_label: pouch.register_label || '',
    bar_revenue: pouch.bar_revenue ?? 0,
    wage_exact: pouch.wage_exact ?? 0,
    wage_paid: pouch.wage_paid ?? 0,
    float_amount: pouch.float_amount ?? DEFAULT_FLOAT,
    n50: pouch.n50 ?? '',
    n20: pouch.n20 ?? '',
    n10: pouch.n10 ?? '',
    n5: pouch.n5 ?? '',
    note: pouch.note || '',
    is_counted: !!pouch.is_counted,
});

const payloadFor = (draft, date, createdBy) => {
    const soll = pouchSoll(draft.float_amount, draft.bar_revenue, draft.wage_paid);
    const ist = pouchIst(draft);
    return {
        date,
        employee_id: draft.employee_id || undefined,
        employee_name: (draft.employee_name || '').trim() || 'Ohne Namen',
        register_label: (draft.register_label || '').trim(),
        bar_revenue: round2(draft.bar_revenue),
        wage_exact: round2(draft.wage_exact),
        wage_paid: round2(draft.wage_paid),
        float_amount: round2(draft.float_amount) || DEFAULT_FLOAT,
        soll,
        n50: Number(draft.n50) || 0,
        n20: Number(draft.n20) || 0,
        n10: Number(draft.n10) || 0,
        n5: Number(draft.n5) || 0,
        ist,
        diff: round2(ist - soll),
        note: (draft.note || '').trim(),
        is_counted: !!draft.is_counted,
        created_by: createdBy,
    };
};

/**
 * Geldbeutel-Abrechnung je Person im Tagesabschluss.
 * Zeile je Person mit Kasse/Zeiteintrag: Bar-Umsatz, Lohn, Soll, Scheine → Ist/Differenz.
 */
export default function CashPouchSection({ date, cashRevenue = 0 }) {
    const queryClient = useQueryClient();
    const permissions = usePermissions();
    const { getRate } = usePayroll();
    const [drafts, setDrafts] = useState([]);
    const [saving, setSaving] = useState(false);
    const seededFor = useRef(null);
    const newKey = useRef(0);

    const { data: pouches = [], isFetched } = useQuery({
        queryKey: ['cash-pouches', date],
        queryFn: async () => asArray(await base44.entities.CashPouch.filter(
            { date },
            { sort: 'created_date', limit: 100 }
        )),
        enabled: !!date,
        staleTime: 60 * 1000,
    });

    // Einmal je Tag: gespeicherte Zeilen laden, fehlende Personen vorbelegen.
    useEffect(() => {
        if (!isFetched || !date || seededFor.current === date) return;
        seededFor.current = date;

        (async () => {
            let worked = [];
            try {
                worked = await loadWorkedEmployees(date);
            } catch (error) {
                // Vorbelegung darf die Abrechnung nicht blockieren
            }

            const rateById = new Map();
            worked.forEach((employee) => {
                rateById.set(employee.id, Number(getRate?.(employee.id, date, employee)) || 0);
            });

            const saved = pouches.map((pouch) => ({
                ...toDraft(pouch),
                rate: rateById.get(pouch.employee_id) || 0,
            }));

            const knownIds = new Set(saved.map((row) => row.employee_id).filter(Boolean));
            const knownNames = new Set(saved.map((row) => (row.employee_name || '').trim().toLowerCase()));
            const singlePerson = worked.length === 1;

            const fresh = worked
                .filter((employee) => {
                    const label = bagLabelFor(employee).toLowerCase();
                    return !knownIds.has(employee.id) && !knownNames.has(label);
                })
                .map((employee) => {
                    const rate = rateById.get(employee.id) || 0;
                    const wageExact = round2((Number(employee.day_hours) || 0) * rate);
                    return {
                        ...emptyRow(),
                        key: `new-${employee.id}`,
                        employee_id: employee.id,
                        employee_name: employee.name || bagLabelFor(employee),
                        bar_revenue: singlePerson ? round2(cashRevenue) : 0,
                        wage_exact: wageExact,
                        wage_paid: roundUpTo5(wageExact),
                        rate,
                    };
                });

            setDrafts([...saved, ...fresh]);
        })();
    }, [isFetched, date, pouches, getRate, cashRevenue]);

    const patch = (key, changes) => setDrafts((prev) => prev.map((row) => (row.key === key ? { ...row, ...changes } : row)));

    const addRow = () => {
        newKey.current += 1;
        setDrafts((prev) => [...prev, { ...emptyRow(), key: `manual-${newKey.current}` }]);
    };

    const save = async () => {
        setSaving(true);
        const createdBy = permissions.employeeName || permissions.employee?.name || undefined;
        try {
            for (const draft of drafts) {
                const payload = payloadFor(draft, date, createdBy);
                if (draft.id) {
                    await base44.entities.CashPouch.update(draft.id, payload);
                } else {
                    const created = await base44.entities.CashPouch.create(payload);
                    patch(draft.key, { id: created.id });
                }
            }
            queryClient.invalidateQueries({ queryKey: ['cash-pouches', date] });
            toast.success('Geldbeutel gespeichert');
        } catch (error) {
            toast.error('Geldbeutel konnten nicht gespeichert werden');
        } finally {
            setSaving(false);
        }
    };

    const remove = async (draft) => {
        if (!window.confirm(`${draft.employee_name || 'Zeile'} wirklich entfernen?`)) return;
        try {
            if (draft.id) await base44.entities.CashPouch.delete(draft.id);
            setDrafts((prev) => prev.filter((row) => row.key !== draft.key));
            queryClient.invalidateQueries({ queryKey: ['cash-pouches', date] });
        } catch (error) {
            toast.error('Zeile konnte nicht entfernt werden');
        }
    };

    const copyText = async () => {
        try {
            await navigator.clipboard.writeText(buildPouchText(date, drafts));
            toast.success('Abrechnung in die Zwischenablage kopiert');
        } catch (error) {
            toast.error('Kopieren nicht möglich');
        }
    };

    const counted = drafts.filter((row) => row.is_counted);
    const sums = counted.reduce((acc, row) => {
        const soll = pouchSoll(row.float_amount, row.bar_revenue, row.wage_paid);
        const ist = pouchIst(row);
        return {
            soll: round2(acc.soll + soll),
            ist: round2(acc.ist + ist),
            diff: round2(acc.diff + (ist - soll)),
        };
    }, { soll: 0, ist: 0, diff: 0 });

    return (
        <Card className="border-border bg-card">
            <CardContent className="px-4 py-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                        <Wallet className="w-4 h-4 text-primary shrink-0" />
                        <p className="text-sm font-semibold text-foreground">Geldbeutel</p>
                    </div>
                    <Button
                        size="sm"
                        className="h-9 gap-1.5 shrink-0"
                        onClick={save}
                        disabled={saving || drafts.length === 0}
                    >
                        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                        Speichern
                    </Button>
                </div>

                <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="outline" className="h-9 gap-1.5 flex-1 min-w-0" onClick={addRow}>
                        <Plus className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Person</span>
                    </Button>
                    <Button
                        size="sm"
                        variant="outline"
                        className="h-9 gap-1.5 flex-1 min-w-0"
                        onClick={copyText}
                        disabled={drafts.length === 0}
                    >
                        <ClipboardCopy className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Abrechnung als Text</span>
                    </Button>
                </div>

                <p className="text-[11px] text-muted-foreground">
                    Soll = {fmtEUR(DEFAULT_FLOAT)} Wechselgeld + Bar-Umsatz − bar ausgezahlter Lohn.
                    Gezählt werden nur Scheine (50/20/10/5), keine Münzen.
                </p>

                {!isFetched && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Lade Abrechnung…
                    </div>
                )}

                {isFetched && drafts.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                        Keine Person mit Kasse oder Zeiteintrag an diesem Tag.
                    </p>
                )}

                {drafts.map((draft) => (
                    <CashPouchRow
                        key={draft.key}
                        draft={draft}
                        onChange={(changes) => patch(draft.key, changes)}
                        onDelete={() => remove(draft)}
                    />
                ))}

                {drafts.length > 0 && (
                    <div className="rounded-xl border border-border bg-surface p-3 space-y-1">
                        <div className="flex items-center justify-between text-[13px]">
                            <span className="text-muted-foreground">Summe Soll</span>
                            <span className="font-semibold tabular-nums text-foreground">{fmtEUR(sums.soll)}</span>
                        </div>
                        <div className="flex items-center justify-between text-[13px]">
                            <span className="text-muted-foreground">Summe Ist</span>
                            <span className="font-semibold tabular-nums text-foreground">{fmtEUR(sums.ist)}</span>
                        </div>
                        <div className="flex items-center justify-between text-[13px]">
                            <span className="text-muted-foreground">Summe Differenz</span>
                            <span className={cn('font-bold tabular-nums', pouchDiffClass(sums.diff))}>{fmtSigned(sums.diff)}</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground pt-1">
                            {counted.length} von {drafts.length} gezählt
                        </p>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}