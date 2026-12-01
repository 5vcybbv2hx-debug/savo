import React, { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Upload, Loader2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { parseBestellberichtFile } from '@/lib/flatpayBestellbericht';
import BestellberichtResult from '@/components/dailyanalysis/BestellberichtResult';

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export default function BestellberichtImport() {
    const queryClient = useQueryClient();
    const inputRef = useRef(null);
    const [dragging, setDragging] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);

    const handleFile = async (file) => {
        if (!file) return;
        setError(null);
        setResult(null);
        setBusy(true);
        try {
            const buffer = await file.arrayBuffer();
            const parsed = parseBestellberichtFile(buffer);

            const source = `flatpay-Bestellbericht ${file.name}`;
            const importedAt = new Date().toISOString();

            for (const day of parsed.days) {
                const fields = {
                    revenue_cash: round2(day.revenue_cash),
                    revenue_ec: round2(day.revenue_ec),
                    other_total: round2(day.other_total),
                    order_count: day.order_count,
                    storno_count: day.storno_count,
                    storno_sum: round2(day.storno_sum),
                    source,
                    imported_at: importedAt,
                };
                const existing = await base44.entities.PosTagesumsatz.filter({ business_date: day.business_date });
                if (existing?.[0]) {
                    await base44.entities.PosTagesumsatz.update(existing[0].id, fields);
                } else {
                    await base44.entities.PosTagesumsatz.create({
                        business_date: day.business_date,
                        ...fields,
                        revenue_other: 0,
                        own_consumption: 0,
                    });
                }
            }

            queryClient.invalidateQueries({ queryKey: ['pos-tagesumsatz'] });
            queryClient.invalidateQueries({ queryKey: ['daily-revenues'] });

            setResult(parsed);
            toast.success(`${parsed.days.length} ${parsed.days.length === 1 ? 'Tag' : 'Tage'} übernommen`);
        } catch (err) {
            setError(err?.message === 'Kein flatpay-Bestellbericht' ? 'Kein flatpay-Bestellbericht' : 'Datei konnte nicht gelesen werden');
        } finally {
            setBusy(false);
            if (inputRef.current) inputRef.current.value = '';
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

                <BestellberichtResult result={result} />
            </CardContent>
        </Card>
    );
}