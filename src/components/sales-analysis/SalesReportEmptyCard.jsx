import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Package, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cleanName, normalizeItemDate } from '@/lib/salesArticles';

const EXTRACTION_SCHEMA = {
    type: 'object',
    properties: {
        date: { type: 'string', description: 'Datum des Berichts im Format DD.MM.YYYY oder YYYY-MM-DD' },
        items: {
            type: 'array',
            description: 'Alle Artikelzeilen des Verkaufsberichts.',
            items: {
                type: 'object',
                properties: {
                    name: { type: 'string', description: 'Artikelname; bei "X Favoriten (Y)" nur Y.' },
                    article_number: { type: 'string', description: 'Artikelnummer, falls im Bericht vorhanden.' },
                    category: { type: 'string' },
                    quantity: { type: 'number' },
                    price: { type: 'number' },
                    revenue: { type: 'number' },
                },
            },
        },
    },
};

/**
 * Ehrlicher Leerzustand: für den Zeitraum liegt kein Verkaufsbericht vor.
 * Der Knopf lädt PDF/xlsx hoch und startet direkt die Auslesung.
 */
export default function SalesReportEmptyCard({ label, defaultDate }) {
    const [busy, setBusy] = useState(false);
    const inputRef = useRef(null);
    const queryClient = useQueryClient();

    const handleFile = async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        setBusy(true);
        try {
            const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
            const result = await base44.integrations.Core.ExtractDataFromUploadedFile({
                file_url: file_uri,
                json_schema: EXTRACTION_SCHEMA,
            });
            if (result.status !== 'success') {
                throw new Error(result.details || 'Die Auslesung ist fehlgeschlagen.');
            }

            const output = result.output || {};
            const items = (output.items || [])
                .map((it) => ({
                    name: cleanName(it.name),
                    article_number: it.article_number || '',
                    category: it.category || '',
                    quantity: Number(it.quantity) || 0,
                    price: Number(it.price) || 0,
                    revenue: Number(it.revenue) || 0,
                }))
                .filter((it) => it.name && it.quantity > 0);

            if (items.length === 0) {
                throw new Error('Im Bericht wurden keine Artikelzeilen erkannt.');
            }

            const detected = normalizeItemDate(output.date);
            const reportDate = /^\d{4}-\d{2}-\d{2}$/.test(detected) ? detected : defaultDate;

            await base44.entities.SalesReport.create({
                report_type: 'Artikelverkäufe',
                report_date: reportDate,
                file_url: file_uri,
                extracted_data: { ...output, items },
                total_revenue: items.reduce((s, it) => s + it.revenue, 0),
                total_transactions: items.reduce((s, it) => s + it.quantity, 0),
                processing_status: 'completed',
                notes: `Ausgelesen aus ${file.name}`,
            });

            queryClient.invalidateQueries({ queryKey: ['sales-reports'] });
            queryClient.invalidateQueries({ queryKey: ['sales-data-items'] });
            toast.success(`${items.length} Artikelzeilen ausgelesen`);
        } catch (error) {
            toast.error(error?.message || 'Bericht konnte nicht verarbeitet werden');
        } finally {
            setBusy(false);
            if (inputRef.current) inputRef.current.value = '';
        }
    };

    return (
        <Card className="p-4">
            <p className="card-head-title">Artikel</p>
            <p className="card-head-meta">Verkaufszahlen je Artikel</p>

            <div className="flex items-start gap-3 mt-3 rounded-xl bg-surface p-3">
                <Package className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                <div className="min-w-0">
                    <p className="text-[13px] font-medium text-foreground">
                        Für {label} liegt noch keine Verkaufsübersicht vor
                    </p>
                    <p className="text-[12px] leading-relaxed text-muted-foreground mt-1">
                        Der Verkaufsbericht (PDF oder xlsx) liefert die Mengen je Artikel.
                        Nach dem Hochladen wird er ausgelesen und hier einsortiert.
                    </p>
                </div>
            </div>

            <input
                ref={inputRef}
                type="file"
                accept=".pdf,.xlsx,.xls"
                onChange={handleFile}
                className="hidden"
            />
            <Button
                className="w-full mt-3"
                disabled={busy}
                onClick={() => inputRef.current?.click()}
            >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                {busy ? 'Wird ausgelesen…' : 'Bericht hochladen'}
            </Button>
        </Card>
    );
}