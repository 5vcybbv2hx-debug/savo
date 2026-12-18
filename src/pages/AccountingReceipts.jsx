/**
 * Belege — Belegerfassung für DATEV-Vorbereitung
 *
 * v2 Verbesserungen:
 *  - Einziger „+ Beleg" Button → Bottom-Sheet mit Foto / Datei / Manuell
 *  - Suche nur bei Bedarf (Icon-Button)
 *  - Kategorie-Filter als Chips
 *  - Karten ohne MwSt-Detail — nur Betrag + Lieferant + Datum
 *  - Visuelles Signal bei fehlendem Bild
 */
import React, { useState, useRef, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { STALE } from '@/lib/queryUtils';
import { base44 } from '@/api/base44Client';
import { usePermissions } from '@/components/auth/usePermissions';
import PermissionDenied from '@/components/auth/PermissionDenied';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
    Camera, Upload, Sparkles, Receipt, Trash2, ExternalLink,
    Plus, Search, X, ChevronLeft, ChevronRight, ImageOff, Pencil, AlertCircle, Files, RefreshCw, BarChart3, Printer
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { format, subMonths, addMonths } from 'date-fns';
import { de } from 'date-fns/locale';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { recordPriceChange } from '@/lib/priceHistoryUtils';
import ReceiptLinesReview from '@/components/accounting/receipts/ReceiptLinesReview';
import ReceiptStats from '@/components/accounting/receipts/ReceiptStats';
import ReceiptPages from '@/components/accounting/receipts/ReceiptPages';
import ReceiptPagesDialog from '@/components/accounting/receipts/ReceiptPagesDialog';
import ScanCaptureDialog from '@/components/accounting/receipts/ScanCaptureDialog';
import ReceiptCropDialog from '@/components/accounting/receipts/ReceiptCropDialog';
import {
    buildLineDecisions, isExpenseReceipt, kindLabel, lineUnitsPerPack,
    parseReceiptMeta, receiptTypeForKind, withReceiptMeta,
} from '@/lib/receiptMeta';
import { linesFromDecisions, loadReceiptLines, saveReceiptLines } from '@/lib/receiptLines';
import { downloadReceiptPdf } from '@/lib/receiptPdf';
import { loadCompanyInfoRecords } from '@/lib/companyInfo';

// ── Konstanten ────────────────────────────────────────────────────────────────
const TAX_RATES = ['0', '7', '19'];
const CATEGORIES = [
    'Getränke', 'Lebensmittel', 'Reinigung', 'Personal',
    'Miete', 'Energie', 'GEMA', 'Versicherung', 'Software',
    'Bewirtung', 'Büro', 'Marketing', 'Sonstiges',
];
const CATEGORY_ACCOUNT = {
    'Getränke': '3400', 'Lebensmittel': '3200', 'Reinigung': '4140',
    'Personal': '4100', 'Miete': '4210', 'Energie': '4240',
    'GEMA': '4990', 'Versicherung': '4360', 'Software': '4980',
    'Bewirtung': '4650', 'Büro': '4930', 'Marketing': '4600', 'Sonstiges': '4990',
};
const fmt = n => (n ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ── Monatsnavigation ──────────────────────────────────────────────────────────
function MonthNav({ value, onChange }) {
    const date = new Date(value + '-01');
    return (
        <div className="flex items-center gap-1.5">
            <button onClick={() => onChange(format(subMonths(date, 1), 'yyyy-MM'))}
                className="w-8 h-8 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-accent transition-all">
                <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-bold text-foreground min-w-[110px] text-center">
                {format(date, 'MMMM yyyy', { locale: de })}
            </span>
            <button onClick={() => onChange(format(addMonths(date, 1), 'yyyy-MM'))}
                className="w-8 h-8 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-accent transition-all">
                <ChevronRight className="w-4 h-4" />
            </button>
        </div>
    );
}

// ── Beleg-Formular ────────────────────────────────────────────────────────────
function ReceiptForm({ data, onChange, duplicate }) {
    return (
        <div className="space-y-3">
            {duplicate && (
                <div className="flex items-start gap-2 rounded-xl border border-status-warn/30 bg-status-warn/10 px-3 py-2 text-xs text-status-warn">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    Belegnummer {duplicate.receipt_number} gibt es bei diesem Lieferanten schon.
                </div>
            )}
            <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Lieferant / Absender *</Label>
                <Input value={data.supplier_name || ''}
                    onChange={e => onChange({ ...data, supplier_name: e.target.value })}
                    placeholder="z.B. Metro, Edeka, Stadtwerke…" className="h-10" />
            </div>
            <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Belegnummer</Label>
                <Input value={data.receipt_number || ''}
                    onChange={e => onChange({ ...data, receipt_number: e.target.value })}
                    placeholder="z.B. RE-4711" className="h-10" />
            </div>
            <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Datum *</Label>
                    <Input type="date" value={data.receipt_date || ''}
                        onChange={e => onChange({ ...data, receipt_date: e.target.value })}
                        className="h-10" />
                </div>
                <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Belegart</Label>
                    <Select value={data.kind || 'rechnung'} onValueChange={v => onChange({ ...data, kind: v })}>
                        <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="rechnung">Rechnung</SelectItem>
                            <SelectItem value="lieferschein">Lieferschein</SelectItem>
                            <SelectItem value="gutschrift">Gutschrift</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Netto (€)</Label>
                    <Input type="number" step="0.01" value={data.amount_net ?? ''}
                        onChange={e => onChange({ ...data, amount_net: parseFloat(e.target.value) || '' })}
                        placeholder="0,00" className="h-10" />
                </div>
                <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Brutto (€) *</Label>
                    <Input type="number" step="0.01" value={data.amount_gross || ''}
                        onChange={e => onChange({ ...data, amount_gross: parseFloat(e.target.value) || '' })}
                        placeholder="0,00" className="h-10" />
                </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">MwSt.</Label>
                    <Select value={String(data.tax_rate ?? 19)}
                        onValueChange={v => onChange({ ...data, tax_rate: Number(v) })}>
                        <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {TAX_RATES.map(r => <SelectItem key={r} value={r}>{r}%</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
                <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Kategorie</Label>
                    <Select value={data.category || ''}
                        onValueChange={v => onChange({ ...data, category: v })}>
                        <SelectTrigger className="h-10"><SelectValue placeholder="Wählen…" /></SelectTrigger>
                        <SelectContent>
                            {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
            </div>
        </div>
    );
}

// ── Beleg-Karte ───────────────────────────────────────────────────────────────
function ReceiptCard({ receipt, onEdit, onDelete, extraPages = [], onOpenPages, onRetry }) {
    const hasImage = !!receipt.file_url;
    const isImage  = hasImage && !receipt.file_url.endsWith('.pdf');
    const pending  = receipt.status === 'auslesung_offen' || receipt.status === 'auslesung_fehlgeschlagen';
    const failed   = receipt.status === 'auslesung_fehlgeschlagen';

    return (
        <div onClick={onEdit}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-border/50 bg-card hover:border-border cursor-pointer transition-all group min-h-[58px]">

            {/* Bild-Thumbnail */}
            <div className={cn(
                'w-9 h-9 rounded-lg flex items-center justify-center shrink-0 overflow-hidden border',
                hasImage ? 'border-border/40 bg-secondary/30' : 'border-dashed border-border/60 bg-secondary/20'
            )}>
                {isImage
                    ? <img src={receipt.file_url} alt="" className="w-full h-full object-cover" />
                    : hasImage
                        ? <Receipt className="w-4 h-4 text-primary" />
                        : <ImageOff className="w-3.5 h-3.5 text-muted-foreground/40" />
                }
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground truncate">
                    {receipt.supplier_name || 'Unbekannt'}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                    {receipt.receipt_date ? format(new Date(receipt.receipt_date), 'dd.MM.yyyy') : '—'}
                    {receipt.category && ` · ${receipt.category}`}
                    {parseReceiptMeta(receipt).kind !== 'rechnung' && ` · ${kindLabel(parseReceiptMeta(receipt).kind)}`}
                    {!hasImage && (
                        <span className="ml-1.5 text-status-warn/80 font-medium">· kein Bild</span>
                    )}
                </p>
                {extraPages.length > 0 && (
                    <button onClick={e => { e.stopPropagation(); onOpenPages(); }}
                        className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline">
                        <Files className="w-3 h-3" /> {extraPages.length + 1} Seiten
                    </button>
                )}
            </div>

            {/* Externer Link bei PDF */}
            {receipt.file_url?.endsWith('.pdf') && (
                <a href={receipt.file_url} target="_blank" rel="noopener noreferrer"
                    onClick={e => e.stopPropagation()}
                    className="text-primary/60 hover:text-primary p-1 shrink-0 transition-colors">
                    <ExternalLink className="w-3.5 h-3.5" />
                </a>
            )}

            {/* Betrag / Auslese-Status */}
            <div className="text-right shrink-0">
                {pending ? (
                    <>
                        <p className={cn('text-[11px] font-semibold leading-tight', failed ? 'text-destructive' : 'text-status-warn')}>
                            {failed ? 'Auslesung fehlgeschlagen' : 'Auslesung läuft'}
                        </p>
                        <button onClick={e => { e.stopPropagation(); onRetry(); }}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline">
                            <RefreshCw className="w-3 h-3" /> {failed ? 'Erneut auslesen' : 'Öffnen'}
                        </button>
                    </>
                ) : (
                    <>
                        <p className="text-sm font-bold text-foreground">{fmt(receipt.amount_gross)} €</p>
                        <p className="text-[10px] text-muted-foreground">{receipt.tax_rate ?? 19}% MwSt.</p>
                    </>
                )}
            </div>

            {/* Löschen */}
            <button onClick={e => { e.stopPropagation(); onDelete(); }}
                className="opacity-100 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all p-1 min-w-[28px] min-h-[28px] flex items-center justify-center shrink-0">
                <Trash2 className="w-3 h-3" />
            </button>
        </div>
    );
}

// ── Upload-Auswahl Sheet ──────────────────────────────────────────────────────
function UploadSheet({ open, onClose, onCamera, onFile, onManual, pageOnly = false }) {
    const fileRef = useRef();

    return (
        <Dialog open={open} onOpenChange={o => !o && onClose()}>
            <DialogContent className="sm:max-w-xs">
                <DialogHeader>
                    <DialogTitle>Beleg hinzufügen</DialogTitle>
                </DialogHeader>
                <div className="space-y-2 py-2">
                    {/* Foto / Scan */}
                    <button onClick={onCamera}
                        className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl border border-border hover:bg-accent/30 transition-all min-h-[56px]">
                        <div className="w-9 h-9 rounded-xl bg-status-warn/15 flex items-center justify-center shrink-0">
                            <Camera className="w-4.5 h-4.5 text-status-warn" />
                        </div>
                        <div className="text-left">
                            <p className="text-sm font-semibold text-foreground">Beleg scannen</p>
                            <p className="text-xs text-muted-foreground">Rahmen · Zuschnitt · KI liest aus</p>
                        </div>
                    </button>

                    {/* Datei */}
                    <label className="cursor-pointer block">
                        <div className="flex items-center gap-3 px-4 py-3.5 rounded-xl border border-border hover:bg-accent/30 transition-all min-h-[56px]">
                            <div className="w-9 h-9 rounded-xl bg-primary/15 flex items-center justify-center shrink-0">
                                <Upload className="w-4.5 h-4.5 text-primary" />
                            </div>
                            <div>
                                <p className="text-sm font-semibold text-foreground">Datei hochladen</p>
                                <p className="text-xs text-muted-foreground">Bild (mit Zuschnitt) oder PDF</p>
                            </div>
                        </div>
                        <input ref={fileRef} type="file" accept="image/*,application/pdf"
                            onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; onClose(); onFile(f); }}
                            className="hidden" />
                    </label>

                    {/* Manuell — nur beim Start eines neuen Belegs */}
                    {!pageOnly && (
                        <button onClick={() => { onClose(); onManual(); }}
                            className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl border border-border hover:bg-accent/30 transition-all min-h-[56px]">
                            <div className="w-9 h-9 rounded-xl bg-secondary flex items-center justify-center shrink-0">
                                <Pencil className="w-4 h-4 text-muted-foreground" />
                            </div>
                            <div className="text-left">
                                <p className="text-sm font-semibold text-foreground">Manuell eingeben</p>
                                <p className="text-xs text-muted-foreground">Ohne Bild — Daten direkt eintippen</p>
                            </div>
                        </button>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}

// ── Hauptseite ────────────────────────────────────────────────────────────────
export default function AccountingReceipts() {
    const permissions  = usePermissions();
    const queryClient  = useQueryClient();

    const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'));
    const [catFilter,     setCatFilter]     = useState('alle');
    const [searchOpen,    setSearchOpen]    = useState(false);
    const [search,        setSearch]        = useState('');
    const [sheetOpen,     setSheetOpen]     = useState(false);
    const [uploadOpen,    setUploadOpen]    = useState(false);
    const [editOpen,      setEditOpen]      = useState(false);
    const [deleteTarget,  setDeleteTarget]  = useState(null);
    const [selected,      setSelected]      = useState(null);
    const [storedLines,   setStoredLines]   = useState(null);
    const [editData,      setEditData]      = useState({});
    const [uploading,     setUploading]     = useState(false);
    const [aiProcessing,  setAiProcessing]  = useState(false);
    const [lineDecisions, setLineDecisions] = useState([]);
    // Beleg-Entwurf: wird vor dem Auslesen angelegt, die Seiten hängen als
    // Dokumente daran (mehrseitig, sortier- und löschbar).
    const [draft,         setDraft]         = useState(null);
    const [draftPages,    setDraftPages]    = useState([]);
    const [step,          setStep]          = useState('form'); // 'pages' | 'form'
    const [addingPage,    setAddingPage]    = useState(false);
    const [pagesTarget,   setPagesTarget]   = useState(null);
    const [scanOpen,      setScanOpen]      = useState(false);
    const [cropFile,      setCropFile]      = useState(null);
    const [extractState,  setExtractState]  = useState('idle'); // idle | running | failed

    // ── Query ─────────────────────────────────────────────────────────────────
    const { data: receipts = [] } = useQuery({
        queryKey: ['accounting-receipts'],
        queryFn:  () => base44.entities.AccountingReceipt.list('-receipt_date', 500),
        staleTime: STALE.MEDIUM,
    });

    const { data: articles = [] } = useQuery({
        queryKey: ['articles'],
        queryFn:  () => base44.entities.Article.list(),
        staleTime: STALE.SLOW,
    });

    const { data: priceHistory = [] } = useQuery({
        queryKey: ['price-history', 'recent'],
        queryFn:  () => base44.entities.PriceHistory.list('-created_date', 10),
        staleTime: STALE.MEDIUM,
    });

    // Weitere Seiten gespeicherter Belege (als Dokument am Beleg verknüpft)
    const { data: receiptDocuments = [] } = useQuery({
        queryKey: ['accounting-receipt-documents'],
        queryFn:  () => base44.entities.Document
            .filter({ category: 'beleg', linked_entity_type: 'AccountingReceipt' }, { limit: 500 })
            .then(res => res?.items ?? res ?? []),
        staleTime: STALE.MEDIUM,
    });

    const extraPagesByReceipt = useMemo(() => {
        const map = {};
        receiptDocuments.forEach(doc => {
            if (!doc.linked_entity_id) return;
            // Seite 1 steht bereits in receipt.file_url
            if (doc.page_order === 1) return;
            (map[doc.linked_entity_id] ||= []).push(doc);
        });
        Object.values(map).forEach(list => list.sort((a, b) => {
            const ao = Number(a.page_order);
            const bo = Number(b.page_order);
            if (Number.isFinite(ao) && Number.isFinite(bo) && ao !== bo) return ao - bo;
            return String(a.name || '').localeCompare(String(b.name || ''), 'de', { numeric: true });
        }));
        return map;
    }, [receiptDocuments]);

    // ── Beleg-Payload ────────────────────────────────────────────────────────
    const buildReceiptPayload = d => ({
        supplier_name:  d.supplier_name,
        receipt_number: d.receipt_number || undefined,
        receipt_date:   d.receipt_date,
        due_date:       d.due_date || undefined,
        receipt_type:   receiptTypeForKind(d.kind),
        amount_gross:   d.amount_gross,
        amount_net:     d.amount_net,
        tax_rate:       d.tax_rate,
        tax_amount:     d.tax_amount,
        category:       d.category,
        payment_method: d.payment_method || undefined,
        file_url:       d.file_url || undefined,
        ai_extracted:   !!d.ai_extracted,
        ai_confidence:  d.ai_confidence,
        status:         'freigegeben',
        datev_account:  CATEGORY_ACCOUNT[d.category] || '4990',
        notes:          withReceiptMeta(d.notes, d),
    });

    // Gleiche Belegnummer beim gleichen Lieferanten?
    const duplicateReceipt = useMemo(() => {
        const number = (editData.receipt_number || '').trim().toLowerCase();
        const supplier = (editData.supplier_name || '').trim().toLowerCase();
        if (!number || !supplier) return null;
        return receipts.find(r =>
            r.id !== selected?.id &&
            (r.receipt_number || '').trim().toLowerCase() === number &&
            (r.supplier_name || '').trim().toLowerCase() === supplier
        ) || null;
    }, [editData.receipt_number, editData.supplier_name, receipts, selected?.id]);

    const updateDecision = (index, patch) => {
        setLineDecisions(prev => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
    };

    // ── Mutations ─────────────────────────────────────────────────────────────
    // Übernimmt geprüfte Einkaufspreise in Artikel, Gebinde und Preishistorie
    const applyPriceUpdates = async (decisions, receipt) => {
        const chosen = (decisions || []).filter(d => d.checked && d.article_id && d.unit_price_net > 0);
        if (chosen.length === 0) return;

        const user = await base44.auth.me().catch(() => null);
        const supplier = (receipt.supplier_name || '').trim();

        for (const d of chosen) {
            const article = articles.find(a => a.id === d.article_id);
            if (!article) continue;

            const units = lineUnitsPerPack(d.line);
            const unitPrice = Math.round(d.unit_price_net * 1000) / 1000;
            const packPrice = Math.round(unitPrice * units * 100) / 100;

            const details = [...(article.supplier_details || [])];
            let entryIdx = details.findIndex(s => (s.supplier_name || '').trim().toLowerCase() === supplier.toLowerCase());
            if (entryIdx === -1) {
                details.push({ supplier_name: supplier, packaging_options: [] });
                entryIdx = details.length - 1;
            }
            const options = [...(details[entryIdx].packaging_options || [])];
            const optIdx = options.findIndex(o => Number(o.units_per_pack) === units);
            const base = optIdx >= 0
                ? options[optIdx]
                : { id: Math.random().toString(36).slice(2, 10), packaging_type: 'Gebinde', is_default: options.length === 0 };
            const option = {
                ...base,
                units_per_pack: units,
                price_per_pack: packPrice,
                price_per_unit: unitPrice,
                deposit_per_unit: d.line.deposit_per_unit ?? base.deposit_per_unit ?? '',
            };
            if (optIdx >= 0) options[optIdx] = option;
            else options.push(option);
            details[entryIdx] = { ...details[entryIdx], supplier_name: supplier, packaging_options: options, purchase_price: unitPrice };

            await base44.entities.Article.update(article.id, {
                purchase_price: unitPrice,
                supplier_details: details,
            });
            await recordPriceChange({
                articleId: article.id,
                articleName: article.name,
                oldPrice: article.purchase_price,
                newPrice: unitPrice,
                user,
                supplierName: supplier,
                note: `Beleg ${receipt.receipt_number || ''}`.trim(),
            });
        }
    };

    // ── Mutations ─────────────────────────────────────────────────────────────
    // Weitere Seiten als Dokumente an den gespeicherten Beleg hängen
    const createPageDocuments = async (receiptRecord, pageList) => {
        const extra = (pageList || []).slice(1);
        if (extra.length === 0) return;
        const label = receiptRecord.receipt_number || receiptRecord.receipt_date || format(new Date(), 'yyyy-MM-dd');
        await Promise.all(extra.map((page, index) => base44.entities.Document.create({
            name: `Beleg ${label} Seite ${index + 2}`,
            file_url: page.url,
            category: 'beleg',
            linked_entity_type: 'AccountingReceipt',
            linked_entity_id: receiptRecord.id,
            linked_entity_name: label,
        })));
    };

    const createMutation = useMutation({
        mutationFn: async ({ receipt, decisions, pageList }) => {
            const created = await base44.entities.AccountingReceipt.create(receipt);
            await createPageDocuments(created, pageList);
            await saveReceiptLines(created, decisions);
            await applyPriceUpdates(decisions, receipt);
            return created;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['accounting-receipts'] });
            queryClient.invalidateQueries({ queryKey: ['accounting-receipt-documents'] });
            queryClient.invalidateQueries({ queryKey: ['articles'] });
            queryClient.invalidateQueries({ queryKey: ['price-history', 'recent'] });
            setUploadOpen(false);
            setEditData({});
            setDraft(null);
            setDraftPages([]);
            setExtractState('idle');
            setStep('form');
            setLineDecisions([]);
            toast.success('Beleg gespeichert');
        },
        onError: () => toast.error('Fehler beim Speichern'),
    });

    const updateMutation = useMutation({
        mutationFn: ({ id, data }) => base44.entities.AccountingReceipt.update(id, data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['accounting-receipts'] });
            setEditOpen(false);
            toast.success('Beleg aktualisiert');
        },
        onError: () => toast.error('Fehler beim Aktualisieren'),
    });

    // Speichern des vorab angelegten Belegs (Entwurf existiert bereits)
    const saveDraftMutation = useMutation({
        mutationFn: async ({ id, payload, decisions }) => {
            const updated = await base44.entities.AccountingReceipt.update(id, payload);
            await saveReceiptLines(updated, decisions);
            await applyPriceUpdates(decisions, payload);
            return updated;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['accounting-receipts'] });
            queryClient.invalidateQueries({ queryKey: ['articles'] });
            queryClient.invalidateQueries({ queryKey: ['price-history', 'recent'] });
            setUploadOpen(false);
            setEditData({});
            setDraft(null);
            setDraftPages([]);
            setExtractState('idle');
            setStep('form');
            setLineDecisions([]);
            toast.success('Beleg gespeichert');
        },
        onError: () => toast.error('Fehler beim Speichern'),
    });

    const deleteMutation = useMutation({
        mutationFn: id => base44.entities.AccountingReceipt.delete(id),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['accounting-receipts'] });
            setDeleteTarget(null);
            setEditOpen(false);
            toast.success('Beleg gelöscht');
        },
        onError: () => toast.error('Fehler beim Löschen'),
    });

    // ── Filter ────────────────────────────────────────────────────────────────
    const monthReceipts = useMemo(() =>
        receipts.filter(r => r.receipt_date?.startsWith(selectedMonth)),
        [receipts, selectedMonth]
    );

    const filtered = useMemo(() => {
        let list = monthReceipts;
        if (catFilter !== 'alle') {
            if (catFilter === 'kein_bild') list = list.filter(r => !r.file_url);
            else list = list.filter(r => r.category === catFilter);
        }
        if (search) {
            const q = search.toLowerCase();
            list = list.filter(r =>
                r.supplier_name?.toLowerCase().includes(q) ||
                r.category?.toLowerCase().includes(q)
            );
        }
        return list;
    }, [monthReceipts, catFilter, search]);

    const totalGross = filtered.filter(isExpenseReceipt).reduce((s, r) => s + (r.amount_gross || 0), 0);
    const missingImages = monthReceipts.filter(r => !r.file_url).length;

    // Kategorien die diesen Monat vorkommen
    const activeCategories = useMemo(() => {
        const cats = [...new Set(monthReceipts.map(r => r.category).filter(Boolean))];
        return cats.sort();
    }, [monthReceipts]);

    // ── Beleg-Entwurf & Seiten ────────────────────────────────────────────────
    const pageLabel = rec => rec?.receipt_number || rec?.receipt_date || format(new Date(), 'yyyy-MM-dd');
    const pageUrlList = list => (list || []).map(p => ({ url: p.file_url || p.url }));

    const loadDraftPages = async receipt => {
        if (!receipt?.id) return [];
        const docs = await base44.entities.Document
            .filter({ category: 'beleg', linked_entity_type: 'AccountingReceipt', linked_entity_id: receipt.id }, { limit: 100 })
            .then(res => res?.items ?? res ?? []);
        return [...docs].sort((a, b) => {
            const ao = Number(a.page_order);
            const bo = Number(b.page_order);
            if (Number.isFinite(ao) && Number.isFinite(bo) && ao !== bo) return ao - bo;
            return String(a.name || '').localeCompare(String(b.name || ''), 'de', { numeric: true });
        });
    };

    // Original zuerst: das bearbeitete Bild wird sofort als Dokument am Beleg
    // gesichert, erst danach startet die Auslesung.
    const savePage = async file => {
        if (!file) return;
        setCropFile(null);
        setAddingPage(false);
        setUploading(true);
        setUploadOpen(true);
        setStep('pages');
        let pending = null;
        try {
            const { file_url } = await base44.integrations.Core.UploadFile({ file });
            let record = draft;
            if (!record) {
                record = await base44.entities.AccountingReceipt.create({
                    receipt_date: format(new Date(), 'yyyy-MM-dd'),
                    receipt_type: 'Eingangsrechnung',
                    status: 'auslesung_offen',
                    file_url,
                    notes: withReceiptMeta('', { kind: 'rechnung' }),
                });
                setDraft(record);
                setLineDecisions([]);
                setEditData({ receipt_date: format(new Date(), 'yyyy-MM-dd'), tax_rate: 19 });
            }
            const order = draftPages.length + 1;
            const label = pageLabel(record);
            const doc = await base44.entities.Document.create({
                name: `Beleg ${label} Seite ${order}`,
                file_url,
                file_type: file.type || 'image/jpeg',
                category: 'beleg',
                linked_entity_type: 'AccountingReceipt',
                linked_entity_id: record.id,
                linked_entity_name: label,
                page_order: order,
            });
            const nextPages = [...draftPages, doc];
            setDraftPages(nextPages);
            queryClient.invalidateQueries({ queryKey: ['accounting-receipts'] });
            queryClient.invalidateQueries({ queryKey: ['accounting-receipt-documents'] });

            // Erste Seite: Auslesung direkt nach dem Sichern.
            // Weitere Seiten laufen erst über „Auslesen".
            if (order === 1) pending = { record, pages: nextPages };
        } catch {
            toast.error('Beleg konnte nicht gespeichert werden');
        } finally {
            setUploading(false);
        }
        if (pending) await runExtraction(pending.record, pending.pages);
    };

    const renumberPages = async list => {
        const label = pageLabel(draft);
        await base44.entities.Document.bulkUpdate(list.map((doc, index) => ({
            id: doc.id,
            page_order: index + 1,
            name: `Beleg ${label} Seite ${index + 1}`,
        })));
    };

    const reorderPages = (from, to) => {
        const next = [...draftPages];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        setDraftPages(next);
        renumberPages(next).catch(() => toast.error('Reihenfolge konnte nicht gespeichert werden'));
    };

    const removePage = async docId => {
        const next = draftPages.filter(p => p.id !== docId);
        try {
            await base44.entities.Document.delete(docId);
            setDraftPages(next);
            if (draft) {
                if (next.length === 0) {
                    if (['auslesung_offen', 'auslesung_fehlgeschlagen'].includes(draft.status)) {
                        await base44.entities.AccountingReceipt.delete(draft.id);
                        setDraft(null);
                        setUploadOpen(false);
                        setStep('form');
                    }
                } else {
                    await base44.entities.AccountingReceipt.update(draft.id, { file_url: next[0].file_url || next[0].url });
                    await renumberPages(next);
                }
            }
            queryClient.invalidateQueries({ queryKey: ['accounting-receipts'] });
            queryClient.invalidateQueries({ queryKey: ['accounting-receipt-documents'] });
        } catch {
            toast.error('Seite konnte nicht gelöscht werden');
        }
    };

    // ── Alle Seiten gemeinsam auslesen ────────────────────────────────────────
    const runExtraction = async (record, pageList) => {
        const list = pageList || draftPages;
        const receipt = record || draft;
        if (!receipt || list.length === 0) return;
        setExtractState('running');
        setAiProcessing(true);

        try {
            const result = await base44.integrations.Core.InvokeLLM({
                prompt: `Du bist ein Buchhalter. Lies diesen Lieferantenbeleg vollständig aus und antworte NUR mit validem JSON.

Du bekommst alle Seiten EINES einzigen Belegs in der richtigen Reihenfolge. Behandle sie als einen Beleg: Die Kopfdaten (Lieferant, Belegnummer, Datum, Summen) stehen nur einmal, auch wenn sie auf weiteren Seiten als Übertrag oder Zwischensumme wiederholt werden. Positionen gehören über Seitengrenzen zusammen und werden in Seitenreihenfolge zu einer einzigen Liste (lines) zusammengeführt — keine Übertrag-Zeilen, keine Zwischensummen.

Kopf:
- supplier_name: Firmenname des Ausstellers
- receipt_number: Belegnummer
- receipt_date: Datum im Format YYYY-MM-DD
- due_date: Fälligkeitsdatum YYYY-MM-DD (leer bei Lieferschein)
- receipt_type: "rechnung", "lieferschein" oder "gutschrift"
- amount_gross: Bruttobetrag als Zahl
- amount_net: Nettobetrag als Zahl
- tax_amount: Steuerbetrag als Zahl
- tax_rate: Steuersatz (0, 7 oder 19)
- category: Eine aus: ${CATEGORIES.join(', ')}
- payment_method: "Bar", "EC", "Überweisung", "Kreditkarte" oder "Sonstiges"
- deposit_total: Summe Pfand in Euro
- freight: Fracht/Transport in Euro
- energy_fee: Energiekostenpauschale in Euro
- discount_total: Rabatte in Euro
- ai_confidence: Konfidenz der Erkennung 0-100

Positionen (lines): jede Belegzeile in Belegreihenfolge
- description: Bezeichnung wie auf dem Beleg
- supplier_article_number: Artikelnummer des Lieferanten
- quantity: Menge als Zahl
- unit: Kürzel Ka, Fl, Do, Fa, Ba oder St
- units_per_pack: Einheiten je Gebinde (ohne Angabe 1)
- unit_price_net: Netto-Preis je Einzeleinheit (Zeilensumme ÷ (Menge × Einheiten je Gebinde))
- line_total_net: Zeilensumme netto
- tax_rate: Steuersatz der Zeile (0, 7 oder 19)
- deposit_per_unit: Pfand je Einzeleinheit in Euro
- line_kind: "artikel" für Warenzeilen, sonst "pfand", "fracht", "energie" oder "rabatt"
Bei Lieferscheinen (receipt_type "lieferschein") alle Preisfelder leer lassen.`,
                image_urls: pageUrlList(list).map(p => p.url),
                response_json_schema: {
                    type: 'object',
                    properties: {
                        supplier_name:          { type: 'string' },
                        receipt_number:         { type: 'string' },
                        receipt_date:           { type: 'string' },
                        due_date:               { type: 'string' },
                        receipt_type:           { type: 'string' },
                        amount_gross:           { type: 'number' },
                        amount_net:             { type: 'number' },
                        tax_amount:             { type: 'number' },
                        tax_rate:               { type: 'number' },
                        category:               { type: 'string' },
                        payment_method:         { type: 'string' },
                        deposit_total:          { type: 'number' },
                        freight:                { type: 'number' },
                        energy_fee:             { type: 'number' },
                        discount_total:         { type: 'number' },
                        ai_confidence:          { type: 'number' },
                        lines: {
                            type: 'array',
                            items: {
                                type: 'object',
                                properties: {
                                    description:             { type: 'string' },
                                    supplier_article_number: { type: 'string' },
                                    quantity:                { type: 'number' },
                                    unit:                    { type: 'string' },
                                    units_per_pack:          { type: 'number' },
                                    unit_price_net:          { type: 'number' },
                                    line_total_net:          { type: 'number' },
                                    tax_rate:                { type: 'number' },
                                    deposit_per_unit:        { type: 'number' },
                                    line_kind:               { type: 'string' },
                                }
                            }
                        },
                    }
                }
            });

            // Ausgelesene Daten am Beleg sichern — nichts geht verloren.
            await base44.entities.AccountingReceipt.update(receipt.id, {
                supplier_name: result.supplier_name,
                receipt_number: result.receipt_number || undefined,
                receipt_date: result.receipt_date || receipt.receipt_date,
                due_date: result.due_date || undefined,
                receipt_type: receiptTypeForKind(result.receipt_type || 'rechnung'),
                amount_gross: result.amount_gross,
                amount_net: result.amount_net,
                tax_amount: result.tax_amount,
                tax_rate: result.tax_rate,
                category: result.category,
                payment_method: result.payment_method || undefined,
                ai_extracted: true,
                ai_confidence: result.ai_confidence,
                status: 'ki_erkannt',
                notes: withReceiptMeta('', {
                    kind: result.receipt_type || 'rechnung',
                    deposit_total: result.deposit_total,
                    freight: result.freight,
                    energy_fee: result.energy_fee,
                    discount_total: result.discount_total,
                }),
            });
            setDraft({ ...receipt, status: 'ki_erkannt' });
            setEditData({
                ...result,
                file_url: receipt.file_url,
                kind: result.receipt_type || 'rechnung',
                status: 'freigegeben',
                ai_extracted: true,
                datev_account: CATEGORY_ACCOUNT[result.category] || '4990',
            });
            setLineDecisions(buildLineDecisions(result.lines, articles, result.supplier_name));
            setExtractState('idle');
            setStep('form');
            queryClient.invalidateQueries({ queryKey: ['accounting-receipts'] });
        } catch {
            // Beleg bleibt mit Original bestehen — nur der Status wechselt.
            setExtractState('failed');
            setStep('pages');
            if (receipt?.id) {
                await base44.entities.AccountingReceipt
                    .update(receipt.id, { status: 'auslesung_fehlgeschlagen' })
                    .catch(() => {});
                setDraft(prev => ({ ...(prev || receipt), status: 'auslesung_fehlgeschlagen' }));
                queryClient.invalidateQueries({ queryKey: ['accounting-receipts'] });
            }
            toast.error('Auslesung fehlgeschlagen — Beleg bleibt gespeichert');
        } finally {
            setAiProcessing(false);
        }
    };

    const handleManual = () => {
        setDraft(null);
        setDraftPages([]);
        setExtractState('idle');
        setStep('form');
        setEditData({ receipt_date: format(new Date(), 'yyyy-MM-dd'), tax_rate: 19, status: 'freigegeben' });
        setUploadOpen(true);
    };

    const resetNewReceipt = () => {
        setUploadOpen(false);
        setDraft(null);
        setDraftPages([]);
        setExtractState('idle');
        setStep('form');
        setEditData({});
        setLineDecisions([]);
    };

    const openEdit = receipt => {
        const meta = parseReceiptMeta(receipt);
        setSelected(receipt);
        setEditData({
            ...receipt,
            kind: meta.kind,
            deposit_total: meta.deposit_total,
            freight: meta.freight,
            energy_fee: meta.energy_fee,
            discount_total: meta.discount_total,
        });
        setStoredLines(null);
        setEditOpen(true);
        loadReceiptLines(receipt.id).then(setStoredLines).catch(() => {});
    };

    const handleSaveNew = () => {
        if (!editData.supplier_name || !editData.receipt_date || !editData.amount_gross) {
            toast.error('Lieferant, Datum und Betrag sind Pflichtfelder');
            return;
        }
        if (duplicateReceipt) {
            toast.warning(`Belegnummer ${duplicateReceipt.receipt_number} gibt es bei diesem Lieferanten schon`);
        }
        const payload = buildReceiptPayload({ ...editData, file_url: draft?.file_url || editData.file_url });
        if (draft) {
            saveDraftMutation.mutate({ id: draft.id, payload, decisions: lineDecisions });
        } else {
            createMutation.mutate({ receipt: payload, decisions: lineDecisions, pageList: [] });
        }
    };

    // Beleg mit fehlgeschlagener Auslesung erneut öffnen
    const openFailedReceipt = async receipt => {
        setSelected(null);
        setDraft(receipt);
        setEditData({ ...receipt, kind: parseReceiptMeta(receipt).kind });
        setExtractState(receipt.status === 'auslesung_fehlgeschlagen' ? 'failed' : 'idle');
        setStep('pages');
        setUploadOpen(true);
        const docs = await loadDraftPages(receipt);
        setDraftPages(docs);
    };

    // Auslesen für einen gespeicherten Beleg öffnen — inklusive erster Seite,
    // damit die Positionen nachträglich am Beleg landen.
    const openExtractionFor = async receipt => {
        setSelected(null);
        setDraft(receipt);
        setEditData({ ...receipt, kind: parseReceiptMeta(receipt).kind });
        setExtractState('idle');
        setStep('pages');
        setUploadOpen(true);
        const docs = await loadDraftPages(receipt);
        const own = receipt.file_url
            ? [{ id: 'main', file_url: receipt.file_url, name: 'Seite 1' }]
            : [];
        setDraftPages([...own, ...docs]);
    };

    // Bild → gleicher Zuschnitt-Schritt, PDF → direkt als Seite
    const handlePickedFile = file => {
        if (!file) return;
        if (file.type?.startsWith('image/')) setCropFile(file);
        else savePage(file);
    };

    const handleSaveEdit = () => {
        if (!selected) return;
        updateMutation.mutate({
            id: selected.id,
            data: {
                ...editData,
                datev_account: CATEGORY_ACCOUNT[editData.category] || '4990',
                notes: withReceiptMeta(editData.notes, editData),
            }
        });
    };

    // ── PDF ───────────────────────────────────────────────────────────────────
    const printReceipt = async (receipt, lines) => {
        const company = await loadCompanyInfoRecords().then(rows => rows[0]).catch(() => null);
        await downloadReceiptPdf(receipt, lines, company);
    };

    const printStoredPdf = () => {
        if (!selected) return;
        printReceipt(selected, storedLines || []);
    };

    const printDraftPdf = () => {
        printReceipt(editData, linesFromDecisions(editData, lineDecisions));
    };

    if (!permissions.canViewAccounting) {
        return <PermissionDenied message="Kein Zugriff auf das Belegarchiv." />;
    }

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <div className="min-h-screen bg-background pb-24 md:pb-8">
            <div className="max-w-2xl mx-auto px-5 py-5 space-y-3">

                {/* ── Header ──────────────────────────────────────────────── */}
                <div className="flex items-center justify-between gap-2">
                    <div>
                        <h1 className="page-title">Belege</h1>
                        <p className="text-xs text-muted-foreground mt-0.5">Scan → KI → DATEV-Export</p>
                    </div>
                    <div className="flex items-center gap-2">
                        {/* Suche als Icon-Toggle */}
                        <button onClick={() => { setSearchOpen(s => !s); if (searchOpen) setSearch(''); }}
                            className={cn(
                                'w-9 h-9 flex items-center justify-center rounded-lg border transition-all',
                                searchOpen
                                    ? 'bg-accent border-border text-foreground'
                                    : 'border-border text-muted-foreground hover:text-foreground hover:bg-accent'
                            )}>
                            {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
                        </button>
                        {/* Einziger Upload-Button */}
                        <Button onClick={() => setSheetOpen(true)}
                            className="h-9 bg-status-warn/70 hover:bg-status-warn/70 text-white gap-1.5">
                            <Plus className="w-4 h-4" /> Beleg
                        </Button>
                    </div>
                </div>

                {/* ── Einstieg Statistik ───────────────────────────────────── */}
                {permissions.canViewAccountingCashbook && (
                    <Link
                        to="/AccountingReceiptStats"
                        className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary/40"
                    >
                        <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <BarChart3 className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[13.5px] font-medium text-foreground">Statistik</span>
                            <span className="block text-[11px] text-muted-foreground truncate">Wareneinsatz, Preise, Lieferanten, Pfand</span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                    </Link>
                )}

                {/* ── Monatsnavigation + Summe ─────────────────────────────── */}
                <div className="flex items-center justify-between">
                    <MonthNav value={selectedMonth} onChange={setSelectedMonth} />
                    <div className="text-right">
                        <p className="text-sm font-bold text-foreground">{fmt(totalGross)} €</p>
                        <p className="text-[10px] text-muted-foreground">{filtered.length} Belege</p>
                    </div>
                </div>

                {/* ── Suche (nur wenn offen) ───────────────────────────────── */}
                {searchOpen && (
                    <Input
                        autoFocus
                        placeholder="Lieferant oder Kategorie suchen…"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="h-10"
                    />
                )}

                {/* ── Kategorie-Filter-Chips ───────────────────────────────── */}
                {monthReceipts.length > 0 && (
                    <div className="flex gap-2 overflow-x-auto pb-0.5 no-scrollbar">
                        <button onClick={() => setCatFilter('alle')}
                            className={cn(
                                'px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition-all',
                                catFilter === 'alle'
                                    ? 'bg-status-warn/70 border-status-warn/70 text-white'
                                    : 'border-border text-muted-foreground hover:border-foreground/30'
                            )}>
                            Alle ({monthReceipts.length})
                        </button>
                        {missingImages > 0 && (
                            <button onClick={() => setCatFilter('kein_bild')}
                                className={cn(
                                    'px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition-all',
                                    catFilter === 'kein_bild'
                                        ? 'bg-status-warn/70 border-status-warn/70 text-white'
                                        : 'border-status-warn/30 text-status-warn hover:border-status-warn/60'
                                )}>
                                ⚠ Kein Bild ({missingImages})
                            </button>
                        )}
                        {activeCategories.map(cat => (
                            <button key={cat} onClick={() => setCatFilter(cat === catFilter ? 'alle' : cat)}
                                className={cn(
                                    'px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition-all',
                                    catFilter === cat
                                        ? 'bg-status-warn/70 border-status-warn/70 text-white'
                                        : 'border-border text-muted-foreground hover:border-foreground/30'
                                )}>
                                {cat} ({monthReceipts.filter(r => r.category === cat).length})
                            </button>
                        ))}
                    </div>
                )}

                {/* ── Beleg-Liste ──────────────────────────────────────────── */}
                {filtered.length === 0 ? (
                    <div className="text-center py-16 text-muted-foreground">
                        <Receipt className="w-12 h-12 mx-auto mb-3 opacity-20" />
                        <p className="font-semibold text-foreground">Keine Belege</p>
                        <p className="text-sm mt-1">
                            {catFilter !== 'alle' ? 'Kein Beleg in dieser Kategorie' : 'Beleg über den Button oben hinzufügen'}
                        </p>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {filtered.map(r => (
                            <ReceiptCard
                                key={r.id}
                                receipt={r}
                                extraPages={extraPagesByReceipt[r.id] || []}
                                onOpenPages={() => setPagesTarget(r)}
                                onEdit={() => openEdit(r)}
                                onDelete={() => setDeleteTarget(r.id)}
                                onRetry={() => openFailedReceipt(r)}
                            />
                        ))}
                    </div>
                )}

                {/* ── Statistik ────────────────────────────────────────────── */}
                <div className="pt-2">
                    <ReceiptStats receipts={receipts} priceHistory={priceHistory} month={selectedMonth} />
                </div>
            </div>

            {/* ── Upload-Auswahl Sheet ─────────────────────────────────────── */}
            <UploadSheet
                open={sheetOpen}
                pageOnly={addingPage}
                onClose={() => { setSheetOpen(false); setAddingPage(false); }}
                onCamera={() => { setSheetOpen(false); setScanOpen(true); }}
                onFile={handlePickedFile}
                onManual={handleManual}
            />

            {/* ── Seiten sammeln / KI / Neu-Beleg Dialog ──────────────────── */}
            <Dialog open={uploadOpen} onOpenChange={o => { if (!o) resetNewReceipt(); }}>
                <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Neuer Beleg</DialogTitle>
                    </DialogHeader>

                    {uploading ? (
                        <div className="flex flex-col items-center justify-center py-12 gap-4">
                            <div className="w-16 h-16 rounded-2xl bg-primary/15 flex items-center justify-center">
                                <Sparkles className="w-8 h-8 text-primary animate-pulse" />
                            </div>
                            <div className="text-center">
                                <p className="font-bold text-foreground">Beleg wird gesichert…</p>
                                <p className="text-xs text-muted-foreground mt-1">Original wird zuerst archiviert</p>
                            </div>
                        </div>
                    ) : step === 'pages' ? (
                        <ReceiptPages
                            pages={draftPages.map(p => ({ id: p.id, url: p.file_url, name: p.name }))}
                            onAdd={() => { setAddingPage(true); setSheetOpen(true); }}
                            onRemove={removePage}
                            onReorder={reorderPages}
                            onExtract={() => runExtraction(draft, draftPages)}
                            busy={uploading || aiProcessing}
                            extracting={aiProcessing}
                            failed={extractState === 'failed'}
                        />
                    ) : (
                        <div className="space-y-4 py-1">
                            {/* Seiten-Vorschau */}
                            {draftPages.length > 0 && (
                                <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
                                    {draftPages.map((page, index) => (
                                        <a key={`${page.file_url}-${index}`} href={page.file_url} target="_blank" rel="noopener noreferrer"
                                            className="relative shrink-0 w-14 h-16 rounded-lg border border-border/50 bg-secondary/20 overflow-hidden flex items-center justify-center">
                                            {page.file_url?.toLowerCase().endsWith('.pdf')
                                                ? <Receipt className="w-4 h-4 text-primary" />
                                                : <img src={page.file_url} alt={`Seite ${index + 1}`} className="w-full h-full object-cover" />}
                                            <span className="absolute bottom-0 left-0 right-0 bg-background/85 backdrop-blur text-[9px] font-semibold text-center text-foreground">
                                                {index + 1}
                                            </span>
                                        </a>
                                    ))}
                                </div>
                            )}
                            {editData.supplier_name && (
                                <div className="flex items-center gap-2 text-xs bg-status-ok/8 border border-status-ok/20 rounded-xl px-3 py-2 text-status-ok">
                                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                    KI hat Daten erkannt — bitte prüfen und ggf. korrigieren
                                </div>
                            )}
                            <ReceiptForm data={editData} onChange={setEditData} duplicate={duplicateReceipt} />
                            <ReceiptLinesReview decisions={lineDecisions} articles={articles} onChange={updateDecision} />
                        </div>
                    )}

                    {!uploading && !aiProcessing && step === 'form' && (
                        <DialogFooter>
                            <Button variant="outline" onClick={resetNewReceipt}>
                                Abbrechen
                            </Button>
                            {lineDecisions.length > 0 && (
                                <Button variant="outline" onClick={printDraftPdf}
                                    title="Beleg als PDF drucken" className="px-3">
                                    <Printer className="w-4 h-4" />
                                </Button>
                            )}
                            <Button onClick={handleSaveNew}
                                disabled={createMutation.isPending || saveDraftMutation.isPending}
                                className="bg-status-warn/70 hover:bg-status-warn/70 text-white flex-1">
                                {createMutation.isPending ? 'Speichert…' : 'Speichern'}
                            </Button>
                        </DialogFooter>
                    )}
                </DialogContent>
            </Dialog>

            {/* ── Bearbeiten Dialog ────────────────────────────────────────── */}
            <Dialog open={editOpen} onOpenChange={o => !o && setEditOpen(false)}>
                <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Beleg bearbeiten</DialogTitle>
                    </DialogHeader>
                    <div className="py-1 space-y-4">
                        {selected?.file_url && (
                            <div className="relative">
                                {selected.file_url.endsWith('.pdf') ? (
                                    <a href={selected.file_url} target="_blank" rel="noopener noreferrer"
                                        className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-primary/20 bg-primary/8 text-primary text-sm">
                                        <Receipt className="w-4 h-4" /> PDF öffnen
                                        <ExternalLink className="w-3.5 h-3.5 ml-auto" />
                                    </a>
                                ) : (
                                    <img src={selected.file_url} alt="Beleg"
                                        className="w-full h-32 object-contain rounded-xl border border-border/50 bg-secondary/20" />
                                )}
                            </div>
                        )}
                        <ReceiptForm data={editData} onChange={setEditData} duplicate={duplicateReceipt} />
                        {storedLines?.length === 0 && selected?.file_url && (
                            <button
                                onClick={() => { setEditOpen(false); openExtractionFor(selected); }}
                                className="ghost-link"
                            >
                                <Sparkles className="w-3.5 h-3.5" /> Positionen auslesen
                            </button>
                        )}
                    </div>
                    <DialogFooter className="gap-2 flex-row">
                        <Button variant="outline" size="sm"
                            onClick={() => setDeleteTarget(selected?.id)}
                            className="text-destructive border-destructive/30 hover:bg-destructive/10 h-9">
                            <Trash2 className="w-3.5 h-3.5 mr-1.5" />Löschen
                        </Button>
                        <Button variant="outline" size="sm" onClick={printStoredPdf}
                            title="Beleg als PDF drucken" className="h-9 px-3">
                            <Printer className="w-3.5 h-3.5" />
                        </Button>
                        <Button onClick={handleSaveEdit}
                            disabled={updateMutation.isPending}
                            className="bg-status-warn/70 hover:bg-status-warn/70 text-white flex-1 h-9">
                            {updateMutation.isPending ? 'Speichert…' : 'Speichern'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* ── Seiten eines Belegs ──────────────────────────────────────── */}
            <ReceiptPagesDialog
                open={!!pagesTarget}
                onClose={() => setPagesTarget(null)}
                receipt={pagesTarget}
                extraPages={pagesTarget ? (extraPagesByReceipt[pagesTarget.id] || []) : []}
            />

            {/* ── Scan-Modus & Zuschnitt ───────────────────────────────────── */}
            <ScanCaptureDialog
                open={scanOpen}
                onClose={() => setScanOpen(false)}
                onCapture={file => { setScanOpen(false); setCropFile(file); }}
            />
            <ReceiptCropDialog
                open={!!cropFile}
                file={cropFile}
                onCancel={() => setCropFile(null)}
                onDone={savePage}
            />

            {/* ── Delete Confirm ───────────────────────────────────────────── */}
            <AlertDialog open={!!deleteTarget} onOpenChange={o => !o && setDeleteTarget(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Beleg löschen?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Der Beleg und das hochgeladene Bild werden dauerhaft entfernt.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Abbrechen</AlertDialogCancel>
                        <AlertDialogAction onClick={() => deleteMutation.mutate(deleteTarget)}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                            Löschen
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}