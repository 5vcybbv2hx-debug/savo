import React, { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, FileText, Loader2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import Money from '@/components/money/Money';
import { buildArticleIndex } from '@/lib/salesArticles';
import {
    FORMAT_LABELS, dateLabel, itemsFromExtraction, itemsFromTable,
    matchArticleNumbers, monthLabel, monthOf, parseCsv,
} from '@/lib/salesReportImport';

const EXTRACTION_SCHEMA = {
    type: 'object',
    properties: {
        format: {
            type: 'string',
            enum: ['gastware', 'flatpay', 'unbekannt'],
            description: 'gastware = Gastware-Artikelstatistik; flatpay = flatpay-Verkaufsübersicht nach Produkt; sonst unbekannt.',
        },
        period_start: { type: 'string', description: 'Beginn des Berichtszeitraums, DD.MM.YYYY oder YYYY-MM-DD' },
        period_end: { type: 'string', description: 'Ende des Berichtszeitraums, DD.MM.YYYY oder YYYY-MM-DD' },
        report_date: { type: 'string', description: 'Berichtsdatum, falls kein Zeitraum angegeben ist' },
        items: {
            type: 'array',
            description: 'Nur echte Artikelzeilen. Kopfzeilen wie "Artikelstatistik 2026", "(Gastware)", Spaltenüberschriften, leere Trennzeilen und Summenzeilen weglassen.',
            items: {
                type: 'object',
                properties: {
                    article_number: { type: 'string', description: 'Artikelnummer / Art.-Nr. wie im Bericht, sonst leer.' },
                    name: { type: 'string', description: 'Bezeichnung; bei "X Favoriten (Y)" nur Y.' },
                    quantity: { type: 'number', description: 'Verkaufte Menge.' },
                    unit: { type: 'string', description: 'Einheit, z. B. Stück, Flasche, Liter.' },
                    revenue: { type: 'number', description: 'Umsatz der Zeile in Euro.' },
                    vat_rate: { type: 'number', description: 'MwSt-Satz in Prozent, falls im Bericht angegeben.' },
                },
            },
        },
    },
    required: ['items'],
};

/**
 * Verkaufsberichte hochladen (PDF oder CSV, mehrere Dateien auf einmal).
 * Zeigt vor dem Speichern Zeitraum, Positionen, Summe und die Zuordnung über
 * die Artikelnummer; Dubletten müssen ausdrücklich bestätigt werden.
 */
export default function SalesReportImportDialog({ open, onOpenChange, defaultDate }) {
    const [entries, setEntries] = useState([]);
    const [saving, setSaving] = useState(false);
    const inputRef = useRef(null);
    const queryClient = useQueryClient();

    const reportsQuery = useQuery({
        queryKey: ['sales-reports'],
        queryFn: () => base44.entities.SalesReport.list('-report_date', 500),
        enabled: open,
        staleTime: 60_000,
    });

    const articleQuery = useQuery({
        queryKey: ['articles', 'sales-analysis'],
        queryFn: () => base44.entities.Article.list('-name', 1000),
        enabled: open,
        staleTime: 10 * 60_000,
    });

    const articleIndex = useMemo(
        () => buildArticleIndex(articleQuery.data || []),
        [articleQuery.data],
    );

    const existing = useMemo(
        () => (reportsQuery.data || []).filter((r) => r.report_type === 'Artikelverkäufe'),
        [reportsQuery.data],
    );

    const duplicatesFor = (entry) => {
        const month = monthOf(entry.reportDate);
        if (!month) return [];
        return existing.filter((r) => monthOf(r.report_date) === month);
    };

    const patch = (id, data) => setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...data } : e)));

    const readOne = async (file, id) => {
        try {
            const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
            let parsed;

            if (/\.csv$/i.test(file.name)) {
                parsed = itemsFromTable(parseCsv(await file.text()), file.name);
            } else {
                const result = await base44.integrations.Core.ExtractDataFromUploadedFile({
                    file_url: file_uri,
                    json_schema: EXTRACTION_SCHEMA,
                });
                if (result.status !== 'success') {
                    throw new Error(result.details || 'Die Auslesung ist fehlgeschlagen.');
                }
                parsed = itemsFromExtraction(result.output, file.name);
            }

            if (!parsed.items.length) {
                throw new Error('Im Bericht wurden keine Artikelzeilen erkannt.');
            }

            const { matched, unmatched } = matchArticleNumbers(parsed.items, articleIndex);
            patch(id, {
                status: 'ready',
                fileUri: file_uri,
                format: parsed.format,
                reportDate: parsed.reportDate || defaultDate || '',
                items: parsed.items,
                totalRevenue: parsed.items.reduce((sum, it) => sum + it.revenue, 0),
                matched,
                unmatched,
                overwrite: false,
            });
        } catch (error) {
            patch(id, { status: 'error', error: error?.message || 'Datei konnte nicht gelesen werden' });
        }
    };

    const handleFiles = async (event) => {
        const files = Array.from(event.target.files || []);
        if (!files.length) return;

        const fresh = files.map((file) => ({
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            fileName: file.name,
            status: 'reading',
        }));
        setEntries((prev) => [...prev, ...fresh]);

        for (let i = 0; i < files.length; i++) {
            await readOne(files[i], fresh[i].id);
        }
        if (inputRef.current) inputRef.current.value = '';
    };

    const remove = (id) => setEntries((prev) => prev.filter((e) => e.id !== id));

    const ready = entries.filter((e) => e.status === 'ready');
    const pending = ready.filter((e) => duplicatesFor(e).length === 0 || e.overwrite);
    const reading = entries.some((e) => e.status === 'reading');

    const save = async () => {
        if (!pending.length) return;
        setSaving(true);
        let saved = 0;
        const failed = [];

        for (const entry of pending) {
            try {
                const response = await base44.functions.invoke('saveSalesReport', {
                    report_date: entry.reportDate,
                    file_url: entry.fileUri,
                    format: entry.format,
                    source_name: entry.fileName,
                    items: entry.items,
                    replace_report_ids: duplicatesFor(entry).map((r) => r.id),
                });
                if (response?.data?.error) throw new Error(response.data.error);
                patch(entry.id, { status: 'saved' });
                saved++;
            } catch (error) {
                failed.push(entry.fileName);
                patch(entry.id, { status: 'error', error: error?.message || 'Speichern fehlgeschlagen' });
            }
        }

        queryClient.invalidateQueries({ queryKey: ['sales-reports'] });
        queryClient.invalidateQueries({ queryKey: ['sales-data-items'] });
        setSaving(false);

        if (saved > 0) {
            toast.success(saved === 1 ? 'Verkaufsbericht gespeichert' : `${saved} Verkaufsberichte gespeichert`);
        }
        if (failed.length) {
            toast.error(`${failed.length} Bericht(e) konnten nicht gespeichert werden`);
            return;
        }
        setEntries([]);
        onOpenChange(false);
    };

    const close = () => {
        if (saving) return;
        setEntries([]);
        onOpenChange(false);
    };

    return (
        <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Verkaufsbericht hochladen</DialogTitle>
                </DialogHeader>

                <p className="text-[12px] leading-relaxed text-muted-foreground">
                    PDF oder CSV, mehrere Dateien auf einmal. Erkannt wird die
                    Gastware-Artikelstatistik oder die flatpay-Verkaufsübersicht nach Produkt.
                    Vor dem Speichern siehst du Zeitraum, Positionen und Umsatz.
                </p>

                <input
                    ref={inputRef}
                    type="file"
                    multiple
                    accept=".pdf,.csv,.xlsx"
                    onChange={handleFiles}
                    className="hidden"
                />
                <Button
                    variant="outline"
                    className="w-full h-10 gap-2"
                    disabled={saving}
                    onClick={() => inputRef.current?.click()}
                >
                    <Upload className="w-4 h-4 text-primary" />
                    Dateien wählen
                </Button>

                <div className="space-y-2">
                    {entries.map((entry) => {
                        const duplicates = entry.status === 'ready' ? duplicatesFor(entry) : [];
                        return (
                            <div key={entry.id} className="rounded-xl border border-border bg-surface/60 p-3">
                                <div className="flex items-start gap-2">
                                    <FileText className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-[13px] font-medium text-foreground truncate">{entry.fileName}</p>

                                        {entry.status === 'reading' && (
                                            <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground mt-1">
                                                <Loader2 className="w-3 h-3 animate-spin" /> wird ausgelesen…
                                            </p>
                                        )}
                                        {entry.status === 'error' && (
                                            <p className="text-[11.5px] text-destructive mt-1">{entry.error}</p>
                                        )}
                                        {entry.status === 'saved' && (
                                            <p className="flex items-center gap-1.5 text-[11.5px] text-status-ok mt-1">
                                                <CheckCircle2 className="w-3 h-3" /> gespeichert
                                            </p>
                                        )}
                                    </div>
                                    {entry.status !== 'saved' && (
                                        <button
                                            type="button"
                                            onClick={() => remove(entry.id)}
                                            className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent shrink-0"
                                            aria-label="Datei entfernen"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>

                                {entry.status === 'ready' && (
                                    <>
                                        <div className="grid grid-cols-2 gap-x-3 gap-y-2 mt-3">
                                            <div>
                                                <p className="text-[11px] text-muted-foreground">Zeitraum</p>
                                                <p className="text-[12.5px] font-medium text-foreground">{monthLabel(entry.reportDate)}</p>
                                                <p className="text-[10.5px] text-muted-foreground">Stand {dateLabel(entry.reportDate)}</p>
                                            </div>
                                            <div>
                                                <p className="text-[11px] text-muted-foreground">Positionen</p>
                                                <p className="text-[12.5px] font-medium text-foreground tabular-nums">
                                                    {entry.items.length}
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-[11px] text-muted-foreground">Summe Umsatz</p>
                                                <p className="text-[12.5px] font-medium text-foreground tabular-nums">
                                                    <Money value={entry.totalRevenue} />
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-[11px] text-muted-foreground">Über Artikelnummer zugeordnet</p>
                                                <p className="text-[12.5px] font-medium text-foreground tabular-nums">
                                                    {entry.matched} von {entry.items.length}
                                                </p>
                                            </div>
                                        </div>

                                        <p className="text-[10.5px] text-muted-foreground mt-2">
                                            Format: {FORMAT_LABELS[entry.format] || FORMAT_LABELS.unbekannt}
                                            {entry.unmatched > 0 && ` · ${entry.unmatched} Position(en) nicht im Artikelstamm`}
                                        </p>

                                        {duplicates.length > 0 && (
                                            <div className="mt-2 rounded-lg border border-status-warn/30 bg-status-warn/10 p-2.5">
                                                <p className="flex items-start gap-1.5 text-[11.5px] text-status-warn">
                                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                                    Für {monthLabel(entry.reportDate)} liegt schon ein Verkaufsbericht vor
                                                    {' '}({duplicates.map((d) => dateLabel(d.report_date)).join(', ')}).
                                                </p>
                                                <label className="flex items-center gap-2 mt-2 text-[11.5px] text-foreground cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={!!entry.overwrite}
                                                        onChange={(ev) => patch(entry.id, { overwrite: ev.target.checked })}
                                                        className="w-4 h-4 accent-[hsl(var(--primary))]"
                                                    />
                                                    Vorhandenen Bericht überschreiben
                                                </label>
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        );
                    })}
                </div>

                <DialogFooter className="gap-2">
                    <Button variant="ghost" onClick={close} disabled={saving}>
                        Abbrechen
                    </Button>
                    <Button onClick={save} disabled={saving || reading || reportsQuery.isLoading || !pending.length}>
                        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {saving
                            ? 'Wird gespeichert…'
                            : pending.length > 1 ? `${pending.length} Berichte übernehmen` : 'Bericht übernehmen'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}