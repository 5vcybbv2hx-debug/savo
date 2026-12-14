import React, { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Upload, Loader2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { parseBestellberichtFile } from '@/lib/flatpayBestellbericht';
import BestellberichtResult from '@/components/dailyanalysis/BestellberichtResult';

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

const dayWord = (n) => (n === 1 ? 'Tag' : 'Tage');

/** Nur die Import-Felder — Handeingaben und Tagesabschluss-Felder bleiben unberührt. */
const importFields = (day, source, importedAt) => ({
    revenue_cash: round2(day.revenue_cash),
    revenue_ec: round2(day.revenue_ec),
    other_total: round2(day.other_total),
    order_count: day.order_count,
    storno_count: day.storno_count,
    storno_sum: round2(day.storno_sum),
    source,
    imported_at: importedAt,
});

export default function BestellberichtImport() {
    const queryClient = useQueryClient();
    const inputRef = useRef(null);
    const [dragging, setDragging] = useState(false);
    const [busy, setBusy] = useState(false);
    const [busyDay, setBusyDay] = useState(null);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);

    const refresh = () => {
        queryClient.invalidateQueries({ queryKey: ['pos-tagesumsatz'] });
        queryClient.invalidateQueries({ queryKey: ['daily-revenues'] });
    };

    const handleFile = async (file) => {
        if (!file) return;
        setError(null);
        setResult(null);
        setBusy(true);
        try {
            const buffer = await file.arrayBuffer();
            const parsed = await parseBestellberichtFile(buffer);

            const source = `flatpay-Bestellbericht ${file.name}`;
            const importedAt = new Date().toISOString();

            const accepted = [];
            const conflicts = [];

            for (const day of parsed.days) {
                const fields = importFields(day, source, importedAt);
                const existing = await base44.entities.PosTagesumsatz.filter({ business_date: day.business_date });
                const record = existing?.[0];

                if (!record) {
                    await base44.entities.PosTagesumsatz.create({
                        business_date: day.business_date,
                        ...fields,
                        revenue_other: 0,
                        own_consumption: 0,
                    });
                    accepted.push(day);
                } else if (String(record.source || '').startsWith('flatpay-Bestellbericht')) {
                    // Echter Neu-Import desselben Berichts
                    await base44.entities.PosTagesumsatz.update(record.id, fields);
                    accepted.push(day);
                } else {
                    // Tag stammt aus dem Tagesabschluss (oder Handeingabe) — nicht überschreiben
                    conflicts.push({ day, existing: record, source, imported_at: importedAt });
                }
            }

            refresh();

            setResult({ ...parsed, days: accepted, conflicts });

            const parts = [];
            if (accepted.length) parts.push(`${accepted.length} ${dayWord(accepted.length)} übernommen`);
            if (conflicts.length) parts.push(`${conflicts.length} ${dayWord(conflicts.length)} zur Prüfung`);
            const message = parts.join(', ');
            if (accepted.length) toast.success(message);
            else toast.warning(message || 'Kein Tag übernommen');
        } catch (err) {
            setError(err?.message === 'Kein flatpay-Bestellbericht' ? 'Kein flatpay-Bestellbericht' : 'Datei konnte nicht gelesen werden');
        } finally {
            setBusy(false);
            if (inputRef.current) inputRef.current.value = '';
        }
    };

    /** Einzelner Tag, bewusst vom Nutzer freigegeben */
    const handleOverride = async (conflict) => {
        setBusyDay(conflict.day.business_date);
        try {
            await base44.entities.PosTagesumsatz.update(
                conflict.existing.id,
                importFields(conflict.day, conflict.source, conflict.imported_at)
            );
            refresh();
            setResult((prev) => ({
                ...prev,
                days: [...prev.days, conflict.day].sort((a, b) => a.business_date.localeCompare(b.business_date)),
                conflicts: prev.conflicts.filter((c) => c.day.business_date !== conflict.day.business_date),
            }));
            toast.success('Bericht übernommen');
        } catch {
            toast.error('Übernahme fehlgeschlagen');
        } finally {
            setBusyDay(null);
        }
    };

    const onDrop = (e) => {
        e.preventDefault();
        setDragging(false);
        if (busy) return;
        const file = e.dataTransfer.files?.[0];
        handleFile(file);
    };

    return (
        <Card className="bg-card border-border/50">
            <CardContent className="p-4 space-y-3">
                <div>
                    <p className="text-sm font-semibold text-foreground">Bestellbericht importieren</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        flatpay-Bestellbericht als xlsx ablegen, Werte werden übernommen
                    </p>
                </div>

                <div
                    onClick={() => !busy && inputRef.current?.click()}
                    onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={onDrop}
                    className={
                        'flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-3 py-6 text-center transition-colors cursor-pointer ' +
                        (dragging ? 'border-primary bg-primary/5' : 'border-border bg-surface hover:border-primary/50')
                    }
                >
                    {busy ? (
                        <>
                            <Loader2 className="w-6 h-6 text-primary animate-spin" />
                            <p className="text-[11.5px] text-muted-foreground">Bericht wird gelesen …</p>
                        </>
                    ) : (
                        <>
                            <Upload className="w-6 h-6 text-muted-foreground" />
                            <p className="text-[11.5px] text-foreground">xlsx hier ablegen oder tippen</p>
                            <p className="text-[10.5px] text-muted-foreground">.xlsx / .xls · eine Datei</p>
                        </>
                    )}
                    <input
                        ref={inputRef}
                        type="file"
                        accept=".xlsx,.xls"
                        className="hidden"
                        onChange={(e) => handleFile(e.target.files?.[0])}
                    />
                </div>

                {error && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-status-danger/10 px-2.5 py-2">
                        <AlertCircle className="w-3.5 h-3.5 text-status-danger shrink-0" />
                        <p className="text-[11.5px] text-status-danger">{error}</p>
                    </div>
                )}

                <BestellberichtResult result={result} onOverride={handleOverride} busyDay={busyDay} />
            </CardContent>
        </Card>
    );
}