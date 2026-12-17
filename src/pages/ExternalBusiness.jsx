/**
 * Außenaufträge — Angebote & Ausgangsrechnungen für externe Events
 * und Werbekostenzuschüsse (WKZ) von Lieferanten/Brauereien.
 *
 * Fluss: Angebot → (bei Zusage) → Rechnung → PDF → gesendet → bezahlt.
 * Rechnungen (doc_status 'Gesendet') fließen in den DATEV-Export ein.
 * Rechnungs-Pflichtangaben nach §14 UStG werden im PDF berücksichtigt.
 */
import React, { useState, useMemo, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { STALE } from '@/lib/queryUtils';
import { usePermissions } from '@/components/auth/usePermissions';
import PermissionDenied from '@/components/auth/PermissionDenied';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { format, addDays, parseISO } from 'date-fns';
import { de } from 'date-fns/locale';
import {
    Plus, Pencil, FileText, Send, CheckCircle2, Ban,
    ArrowRightLeft, Euro, X, ReceiptText, Calculator, Users
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import OfferCalculation from '@/components/external/OfferCalculation';
import ConsumptionConfirmModal, { confirmedQuantity } from '@/components/external/ConsumptionConfirmModal';
import BankAccountSelect, { defaultBankAccountId, ibanLast4 } from '@/components/external/BankAccountSelect';
import { Landmark } from 'lucide-react';
import {
    CAT_EVENT, CAT_WKZ, CAT_GUTSCHEIN, DEFAULT_ACCOUNT,
    eur, today, emptyPosition, downloadPdf,
} from '@/lib/invoicePdf';
import { syncJobFromOffer, clearJobOfferLink } from '@/lib/externalVorgang';

// Kategorien, Helfer (eur/today/emptyPosition) und die PDF-Erzeugung kommen
// aus @/lib/invoicePdf.

// Empfänger-Ergänzung: Land + Steuernummer.
// Die Steuernummer wird automatisch aus den Firmendaten (CompanyInfo) vorbelegt,
// kann aber pro Rechnung/Angebot überschrieben werden.
function RecipientExtraFields({ record, setField, company }) {
    const companyTaxId = company?.tax_id || '';
    return (
        <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
                <Label className="text-[11px]">Land</Label>
                <Input
                    value={record.recipient_country || 'Deutschland'}
                    onChange={(e) => setField('recipient_country', e.target.value)}
                    placeholder="Deutschland"
                />
            </div>
            <div className="space-y-1.5">
                <Label className="text-[11px]">Steuernummer</Label>
                <Input
                    value={record.recipient_vat_id || companyTaxId}
                    onChange={(e) => setField('recipient_vat_id', e.target.value)}
                    placeholder={companyTaxId || 'z.B. DE123456789'}
                />
            </div>
        </div>
    );
}

// ── Adresse: drei Einzelfelder (Straße, PLZ, Ort) ──────────────────────────
function AddressFields({ record, setField }) {
    return (
        <div className="space-y-1.5">
            <Label>Anschrift</Label>
            <Input
                value={record.customer_street || ''}
                onChange={(e) => setField('customer_street', e.target.value)}
                placeholder="Straße und Hausnummer"
            />
            <div className="flex gap-2">
                <Input
                    value={record.customer_postal_code || ''}
                    onChange={(e) => setField('customer_postal_code', e.target.value)}
                    placeholder="PLZ"
                    className="w-24"
                />
                <Input
                    value={record.customer_city || ''}
                    onChange={(e) => setField('customer_city', e.target.value)}
                    placeholder="Ort"
                    className="flex-1"
                />
            </div>
        </div>
    );
}

// ── Nummernkreis: fortlaufend & lückenlos pro Jahr ─────────────────────────────
async function nextNumber(records, field, prefix) {
    const year = new Date().getFullYear();
    const re = new RegExp(`^${prefix}-${year}-(\\d+)$`);
    const max = records.reduce((m, r) => {
        const match = String(r[field] || '').match(re);
        return match ? Math.max(m, parseInt(match[1])) : m;
    }, 0);
    return `${prefix}-${year}-${String(max + 1).padStart(3, '0')}`;
}

// ── Status-Badges ─────────────────────────────────────────────────────────────
function StatusBadge({ status }) {
    const styles = {
        'Entwurf': 'bg-secondary text-muted-foreground border-border',
        'Gesendet': 'bg-primary/10 text-primary border-primary/30',
        'Bestätigt': 'bg-status-ok/10 text-status-ok border-status-ok/30',
        'Abgelehnt': 'bg-destructive/10 text-destructive border-destructive/30',
        'Rechnung erstellt': 'bg-primary/10 text-primary border-primary/30',
        'bezahlt': 'bg-status-ok/10 text-status-ok border-status-ok/30',
        'offen': 'bg-status-warn/10 text-status-warn border-status-warn/30',
        'überfällig': 'bg-destructive/10 text-destructive border-destructive/30',
        'Storniert': 'bg-destructive/10 text-muted-foreground border-border/50 line-through',
        'teilbezahlt': 'bg-status-warn/10 text-status-warn border-status-warn/30',
    };
    return (
        <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap', styles[status] || styles['Entwurf'])}>
            {status}
        </span>
    );
}

export default function ExternalBusiness() {
    const permissions = usePermissions();
    const queryClient = useQueryClient();
    const [tab, setTab] = useState('invoices');
    const [editing, setEditing] = useState(null);   // 'offer' | 'invoice' | null
    const [record, setRecord] = useState(null);
    const [confirmOffer, setConfirmOffer] = useState(null); // Offer, dessen Verbrauch bestätigt werden muss
    const location = useLocation();

    // ── Quick-Prefill aus dem Gutschein-Modul ───────────────────────────────
    // /ExternalBusiness?new_invoice_voucher={voucherId} → fertige Wert-Rechnung
    // (Gutschein-Verkauf auf Rechnung, 0 % USt, eine Position über den Gutscheinwert)
    useEffect(() => {
        const voucherId = new URLSearchParams(location.search).get('new_invoice_voucher');
        if (!voucherId) return undefined;
        let cancelled = false;
        base44.entities.Voucher.get(voucherId)
            .then(v => {
                if (!v || cancelled) return;
                const value = Number(v.original_value) || 0;
                const label = `Gutschein Nr. ${v.voucher_number} — SAVO Lounge`;
                setRecord({
                    category: CAT_GUTSCHEIN,
                    customer_name: v.holder_name || '',
                    customer_address: '',
                    customer_street: '',
                    customer_postal_code: '',
                    customer_city: '',
                    recipient_vat_id: '',
                    recipient_country: 'Deutschland',
                    supplier_name: '',
                    supplier_id: '',
                    linked_event_id: '',
                    positions: [{ ...emptyPosition(), description: label, quantity: 1, unit_price: value }],
                    tax_rate: 0,
                    description: label,
                    notes: `Gutschein Nr. ${v.voucher_number}`,
                    notes_public: false,
                    guests: null,
                    event_start_time: '',
                    event_end_time: '',
                    staff_count: null,
                    amount_net: value,
                    amount_gross: value,
                    invoice_date: today(),
                    service_date: v.issue_date || today(),
                    service_date_type: 'Einzel',
                    service_date_end: '',
                    due_date: format(addDays(new Date(), 14), 'yyyy-MM-dd'),
                    datev_account: DEFAULT_ACCOUNT[CAT_GUTSCHEIN],
                    doc_status: 'Entwurf',
                });
                setEditing('invoice');
            })
            .catch(() => toast.error('Gutschein konnte nicht geladen werden'));
        return () => { cancelled = true; };
    }, [location.search]);

    // ── Daten ───────────────────────────────────────────────────────────────
    const { data: invoices = [] } = useQuery({
        queryKey: ['external-invoices'],
        queryFn: () => base44.entities.DebitorInvoice.list('-invoice_date', 500),
        staleTime: STALE.MEDIUM,
    });
    const { data: offers = [] } = useQuery({
        queryKey: ['external-offers'],
        queryFn: () => base44.entities.Offer.list('-offer_date', 500),
        staleTime: STALE.MEDIUM,
    });
    const { data: suppliers = [] } = useQuery({
        queryKey: ['wkz-suppliers'],
        queryFn: () => base44.entities.Supplier.list(),
        staleTime: STALE.LONG,
    });
    const { data: events = [] } = useQuery({
        queryKey: ['external-events'],
        queryFn: () => base44.entities.Event.list('date', 100),
        staleTime: STALE.MEDIUM,
    });
    const { data: companyList = [] } = useQuery({
        queryKey: ['company-info'],
        queryFn: () => base44.entities.CompanyInfo.list(),
        staleTime: STALE.LONG,
    });
    const company = companyList?.[0] || null;
    const { data: bankAccounts = [] } = useQuery({
        queryKey: ['bank-accounts'],
        queryFn: () => base44.entities.BankAccount.list(),
        staleTime: STALE.LONG,
    });
    // Außeneinsätze für die optionale Verknüpfung Angebot ↔ Einsatz
    const { data: externalJobs = [] } = useQuery({
        queryKey: ['external-jobs'],
        queryFn: () => base44.entities.ExternalJob.list('-event_date', 300),
        staleTime: STALE.MEDIUM,
    });

    // ── Kennzahlen ──────────────────────────────────────────────────────────
    const openInvoices = useMemo(() =>
        invoices.filter(i => i.doc_status !== 'Storniert' && i.payment_status !== 'bezahlt'),
        [invoices]);
    const openOfferList = useMemo(() =>
        offers.filter(o => !['Abgelehnt', 'Rechnung erstellt'].includes(o.status)),
        [offers]);
    const openSum = openInvoices.reduce((s, i) => s + (i.amount_gross || 0), 0);

    // ── Mutations ───────────────────────────────────────────────────────────
    const invalidate = () => {
        queryClient.invalidateQueries({ queryKey: ['external-invoices'] });
        queryClient.invalidateQueries({ queryKey: ['external-offers'] });
        queryClient.invalidateQueries({ queryKey: ['external-jobs'] });
    };

    const saveInvoice = useMutation({
        mutationFn: ({ id, data }) => id
            ? base44.entities.DebitorInvoice.update(id, data)
            : base44.entities.DebitorInvoice.create(data),
        onSuccess: () => { invalidate(); setEditing(null); setRecord(null); toast.success('Rechnung gespeichert'); },
        onError: (e) => toast.error('Speichern fehlgeschlagen: ' + e.message),
    });
    const saveOffer = useMutation({
        mutationFn: async ({ id, data }) => {
            const saved = id
                ? await base44.entities.Offer.update(id, data)
                : await base44.entities.Offer.create(data);
            // Verknüpften Außeneinsatz nachziehen (Fehler blockieren das Speichern nicht)
            await syncJobFromOffer({ ...data, ...saved, id: saved?.id || id });
            return saved;
        },
        onSuccess: () => { invalidate(); setEditing(null); setRecord(null); toast.success('Angebot gespeichert'); },
        onError: (e) => toast.error('Speichern fehlgeschlagen: ' + e.message),
    });
    const updateInvoice = useMutation({
        mutationFn: ({ id, data }) => base44.entities.DebitorInvoice.update(id, data),
        onSuccess: () => { invalidate(); toast.success('Aktualisiert'); },
    });
    const updateOffer = useMutation({
        mutationFn: async ({ id, data }) => {
            const saved = await base44.entities.Offer.update(id, data);
            // Storniert (Abgelehnt) → Einsatz löst die Verknüpfung, sonst Status nachziehen
            if (data.status === 'Abgelehnt') await clearJobOfferLink({ ...saved, id });
            else if (data.status) await syncJobFromOffer({ ...saved, id });
            return saved;
        },
        onSuccess: () => { invalidate(); toast.success('Aktualisiert'); },
    });

    // ── Formular ────────────────────────────────────────────────────────────
    const openNew = (kind) => {
        const isInvoice = kind === 'invoice';
        const cat = CAT_EVENT;
        setRecord({
            category: cat,
            customer_name: '',
            customer_address: '',
            customer_street: '',
            customer_postal_code: '',
            customer_city: '',
            recipient_vat_id: '',
            recipient_country: 'Deutschland',
            supplier_name: '',
            supplier_id: '',
            linked_event_id: '',
            external_job_id: '',
            positions: [emptyPosition()],
            tax_rate: 19,
            description: '',
            notes: '',
            notes_public: false,
            // Kalkulationsfelder (Angebote)
            guests: null,
            event_start_time: '',
            event_end_time: '',
            staff_count: null,
            ...(isInvoice
                ? { invoice_date: today(), service_date: today(), service_date_type: 'Einzel', service_date_end: '', due_date: format(addDays(new Date(), 14), 'yyyy-MM-dd'), datev_account: DEFAULT_ACCOUNT[cat], bank_account_id: defaultBankAccountId(bankAccounts, company) }
                : { offer_date: today(), valid_until: format(addDays(new Date(), 30), 'yyyy-MM-dd'), service_date: today(), service_date_type: 'Einzel', service_date_end: '' }),
        });
        setEditing(kind);
    };

    const openEdit = (kind, r) => {
        setRecord({
            ...r,
            positions: (r.positions && r.positions.length) ? r.positions : [emptyPosition()],
        });
        setEditing(kind);
    };

    const setField = (k, v) => setRecord(r => ({ ...r, [k]: v }));
    const setPosition = (i, k, v) => setRecord(r => {
        const positions = r.positions.map((p, idx) => idx === i ? { ...p, [k]: v } : p);
        return { ...r, positions };
    });
    const addPosition = () => setRecord(r => ({ ...r, positions: [...r.positions, emptyPosition()] }));
    const removePosition = (i) => setRecord(r => ({ ...r, positions: r.positions.filter((_, idx) => idx !== i) }));

    const totals = useMemo(() => {
        const positions = record?.positions || [];
        const net = positions.reduce((s, p) => s + (Number(p.quantity) || 0) * (Number(p.unit_price) || 0), 0);
        const rate = Number(record?.tax_rate) || 0;
        const vat = net * rate / 100;
        // Kalkulationssummen (intern)
        const wareneinsatz = positions.reduce((s, p) => s + (Number(p.quantity) || 0) * (Number(p.ek_per_unit) || 0), 0);
        const revenueMax = positions.reduce((s, p) => s + (Number(p.quantity_provided) || 0) * (Number(p.unit_price) || 0), 0);
        const db = net - wareneinsatz;
        // Personalkosten (Rechnung)
        const staffCost = (Number(record?.staff_hours) || 0) * (Number(record?.staff_hourly_rate) || 0);
        return { net, vat, gross: net + vat, wareneinsatz, revenueExpected: net, revenueMax, db, marge: net > 0 ? db / net : 0, staffCost };
    }, [record]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        const isInvoice = editing === 'invoice';
        const positions = record.positions
            .filter(p => p.description?.trim())
            .map(p => ({
                ...p,
                quantity: Number(p.quantity) || 0,
                actual_quantity: p.actual_quantity != null && p.actual_quantity !== '' ? Number(p.actual_quantity) : null,
                unit_price: Number(p.unit_price) || 0,
                total: (Number(p.quantity) || 0) * (Number(p.unit_price) || 0),
            }));
        if (!positions.length) { toast.error('Mindestens eine Position mit Beschreibung nötig'); return; }
        const composedAddress = [record.customer_street, [record.customer_postal_code, record.customer_city].filter(Boolean).join(' ')].filter(Boolean).join('\n');
        const data = {
            category: record.category,
            positions,
            tax_rate: Number(record.tax_rate) || 0,
            amount_net: totals.net,
            tax_amount: totals.vat,
            amount_gross: totals.gross,
            customer_name: record.category === CAT_WKZ ? (record.customer_name || '') : record.customer_name,
            customer_address: composedAddress || record.customer_address || '',
            customer_street: record.customer_street || '',
            customer_postal_code: record.customer_postal_code || '',
            customer_city: record.customer_city || '',
            recipient_vat_id: record.recipient_vat_id || '',
            recipient_country: record.recipient_country || 'Deutschland',
            supplier_name: record.supplier_name || '',
            supplier_id: record.supplier_id || '',
            linked_event_id: record.linked_event_id || '',
            description: record.description || '',
            notes: record.notes || '',
            notes_public: !!record.notes_public,
        };
        // Kalkulationsfelder (nur fuer Angebote)
        if (!isInvoice) {
            Object.assign(data, {
                guests: record.guests || null,
                event_start_time: record.event_start_time || '',
                event_end_time: record.event_end_time || '',
                staff_count: record.staff_count || null,
                wareneinsatz_total: totals.wareneinsatz,
                revenue_expected_total: totals.revenueExpected,
                revenue_max_total: totals.revenueMax,
                db_expected_total: totals.db,
                db_marge_total: totals.marge,
            });
        }
        if (isInvoice) {
            // Bankkonto-Snapshot zum Rechnungszeitpunkt (historisch korrekt)
            const effectiveBankId = record.bank_account_id || defaultBankAccountId(bankAccounts, company);
            const bankAcc = effectiveBankId ? bankAccounts.find(a => a.id === effectiveBankId) : null;
            Object.assign(data, {
                invoice_date: record.invoice_date,
                service_date: record.service_date || record.invoice_date,
                service_date_type: record.service_date_type || 'Einzel',
                service_date_end: record.service_date_type === 'Zeitraum' ? (record.service_date_end || '') : '',
                due_date: record.due_date,
                datev_account: record.datev_account || DEFAULT_ACCOUNT[record.category],
                payment_status: record.payment_status || 'offen',
                doc_status: record.doc_status || 'Entwurf',
                staff_hours: record.staff_hours != null && record.staff_hours !== '' ? Number(record.staff_hours) : null,
                staff_hourly_rate: record.staff_hourly_rate != null && record.staff_hourly_rate !== '' ? Number(record.staff_hourly_rate) : null,
                staff_cost_total: totals.staffCost || null,
                bank_account_id: effectiveBankId || '',
                bank_name_snapshot: bankAcc?.bank_name || '',
                iban_snapshot: bankAcc?.iban || '',
                bic_snapshot: bankAcc?.bic || '',
            });
            if (!record.id) data.invoice_number = await nextNumber(invoices, 'invoice_number', 'RE');
            saveInvoice.mutate({ id: record.id, data });
        } else {
            Object.assign(data, {
                offer_date: record.offer_date,
                valid_until: record.valid_until,
                status: record.status || 'Entwurf',
                service_date: record.service_date || record.offer_date,
                service_date_type: record.service_date_type || 'Einzel',
                service_date_end: record.service_date_type === 'Zeitraum' ? (record.service_date_end || '') : '',
                external_job_id: record.external_job_id || '',
            });
            if (!record.id) data.offer_number = await nextNumber(offers, 'offer_number', 'AN');
            saveOffer.mutate({ id: record.id, data });
        }
    };

    // ── Angebot → Rechnung (mit Bestätigung des tatsächlichen Verbrauchs) ────
    // rows enthält je Position die kategorie-spezifisch bestätigten Werte aus dem
    // ConsumptionConfirmModal. Rechnungspositionen nutzen die BESTÄTIGTEN Mengen,
    // Summen werden neu berechnet, actual_quantity + Wareneinsatz/DB aktualisiert.
    const convertOffer = useMutation({
        mutationFn: async ({ offer, rows, bankAccount }) => {
            const srcPositions = (offer.positions || []).filter(p => p.description?.trim());

            // Bestätigte Mengen pro Position inkl. Zeilensumme
            const confirmedPositions = srcPositions.map((p, i) => {
                const qty = confirmedQuantity(p, rows?.[i]);
                const unit_price = Number(p.unit_price) || 0;
                return {
                    ...p,
                    quantity: qty,
                    actual_quantity: qty,
                    unit_price,
                    total: qty * unit_price,
                };
            });

            const rate = Number(offer.tax_rate) || 0;
            const net = confirmedPositions.reduce((s, p) => s + p.total, 0);
            const vat = net * rate / 100;
            const gross = net + vat;

            // Wareneinsatz + Deckungsbeitrag auf Basis der BESTÄTIGTEN Mengen
            const wareneinsatz = confirmedPositions.reduce((s, p) => s + (p.quantity || 0) * (Number(p.ek_per_unit) || 0), 0);
            const db = net - wareneinsatz;

            const invoiceNumber = await nextNumber(invoices, 'invoice_number', 'RE');
            const invoice = await base44.entities.DebitorInvoice.create({
                invoice_number: invoiceNumber,
                invoice_date: today(),
                service_date: offer.service_date || today(),
                service_date_type: offer.service_date_type || 'Einzel',
                service_date_end: offer.service_date_type === 'Zeitraum' ? (offer.service_date_end || '') : '',
                due_date: format(addDays(new Date(), 14), 'yyyy-MM-dd'),
                category: offer.category,
                customer_name: offer.customer_name || '',
                customer_address: offer.customer_address || '',
                customer_street: offer.customer_street || '',
                customer_postal_code: offer.customer_postal_code || '',
                customer_city: offer.customer_city || '',
                recipient_vat_id: offer.recipient_vat_id || '',
                recipient_country: offer.recipient_country || 'Deutschland',
                supplier_name: offer.supplier_name || '',
                supplier_id: offer.supplier_id || '',
                linked_event_id: offer.linked_event_id || '',
                positions: confirmedPositions,
                tax_rate: rate,
                amount_net: net,
                tax_amount: vat,
                amount_gross: gross,
                description: offer.description || '',
                notes: offer.notes || '',
                notes_public: !!offer.notes_public,
                offer_id: offer.id,
                offer_number: offer.offer_number,
                datev_account: DEFAULT_ACCOUNT[offer.category] || '8000',
                payment_status: 'offen',
                doc_status: 'Entwurf',
                service_date_type: 'Einzel',
                bank_account_id: bankAccount?.id || '',
                bank_name_snapshot: bankAccount?.bank_name || '',
                iban_snapshot: bankAccount?.iban || '',
                bic_snapshot: bankAccount?.bic || '',
            });
            await base44.entities.Offer.update(offer.id, {
                status: 'Rechnung erstellt',
                converted_invoice_id: invoice.id,
                // Wareneinsatz auf Basis der bestätigten Mengen neu berechnen
                wareneinsatz_total: wareneinsatz,
                revenue_expected_total: net,
                db_expected_total: db,
                db_marge_total: net > 0 ? db / net : 0,
                positions: confirmedPositions,
            });
            // Kette schließen: Einsatz kennt jetzt seine Rechnung
            if (offer.external_job_id) {
                try {
                    await base44.entities.ExternalJob.update(offer.external_job_id, {
                        invoice_id: invoice.id,
                        offer_status: 'Rechnung erstellt',
                    });
                } catch {
                    // Verknüpfung ist Beiwerk — Rechnung bleibt bestehen
                }
            }
            return invoice;
        },
        onSuccess: (inv) => {
            invalidate();
            setConfirmOffer(null);
            toast.success(`Rechnung ${inv.invoice_number} erstellt — jetzt PDF erzeugen und senden`);
        },
        onError: (e) => toast.error('Konvertierung fehlgeschlagen: ' + e.message),
    });

    // ── Stornorechnung erzeugen (§14a Abs. 3 UStG) ──────────────────────────
    const stornoInvoice = useMutation({
        mutationFn: async (original) => {
            const stornoNumber = await nextNumber(invoices, 'invoice_number', 'ST');
            const storno = await base44.entities.DebitorInvoice.create({
                invoice_number: stornoNumber,
                invoice_date: today(),
                service_date: today(),
                due_date: today(),
                category: original.category,
                customer_name: original.customer_name || '',
                customer_address: original.customer_address || '',
                customer_street: original.customer_street || '',
                customer_postal_code: original.customer_postal_code || '',
                customer_city: original.customer_city || '',
                recipient_vat_id: original.recipient_vat_id || '',
                recipient_country: original.recipient_country || 'Deutschland',
                supplier_name: original.supplier_name || '',
                supplier_id: original.supplier_id || '',
                linked_event_id: original.linked_event_id || '',
                positions: (original.positions || []).map(p => ({
                    description: p.description || '',
                    quantity: Number(p.quantity) || 0,
                    unit_price: -(Number(p.unit_price) || 0),
                    total: -((Number(p.quantity) || 0) * (Number(p.unit_price) || 0)),
                })),
                tax_rate: original.tax_rate || 19,
                amount_net: -(original.amount_net || 0),
                tax_amount: -(original.tax_amount || 0),
                amount_gross: -(original.amount_gross || 0),
                description: `Stornorechnung zu ${original.invoice_number}`,
                notes: original.notes || '',
                notes_public: !!original.notes_public,
                storno_reference: original.invoice_number,
                datev_account: original.datev_account || DEFAULT_ACCOUNT[original.category],
                payment_status: 'bezahlt',
                paid_date: today(),
                paid_amount: -(original.amount_gross || 0),
                doc_status: 'Gesendet',
                service_date_type: 'Einzel',
            });
            await base44.entities.DebitorInvoice.update(original.id, {
                doc_status: 'Storniert',
            });
            return storno;
        },
        onSuccess: (storno) => {
            invalidate();
            toast.success(`Stornorechnung ${storno.invoice_number} erstellt — PDF herunterladen und an Empfänger senden.`);
        },
        onError: (e) => toast.error('Stornierung fehlgeschlagen: ' + e.message),
    });

    // ── Render ──────────────────────────────────────────────────────────────
    if (!permissions.canViewAccounting) {
        return <PermissionDenied message="Kein Zugriff auf Außenaufträge." />;
    }

    const invoiceActions = (r) => {
        if (r.doc_status === 'Storniert') return null;
        return (
            <div className="flex flex-wrap gap-1.5 justify-end">
                <Button variant="outline" size="sm" className="h-7 text-[11px] gap-1" onClick={() => downloadPdf('invoice', r, company)}>
                    <FileText className="w-3 h-3" /> PDF
                </Button>
                {r.doc_status === 'Entwurf' && (
                    <Button variant="outline" size="sm" className="h-7 text-[11px] gap-1" onClick={() => updateInvoice.mutate({ id: r.id, data: { doc_status: 'Gesendet' } })}>
                        <Send className="w-3 h-3" /> Gesendet
                    </Button>
                )}
                {r.payment_status !== 'bezahlt' && r.doc_status === 'Gesendet' && (
                    <Button variant="outline" size="sm" className="h-7 text-[11px] gap-1 text-status-ok hover:text-status-ok border-status-ok/30" onClick={() => updateInvoice.mutate({ id: r.id, data: { payment_status: 'bezahlt', paid_date: today(), paid_amount: r.amount_gross } })}>
                        <CheckCircle2 className="w-3 h-3" /> Bezahlt
                    </Button>
                )}
                {r.doc_status !== 'Gesendet' && !r.storno_reference && (
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive" title="Stornorechnung erzeugen" onClick={() => { if (confirm(`Rechnung ${r.invoice_number} stornieren?\n\nEs wird eine Stornorechnung mit eigenem Nummernkreis (ST-…) erstellt und die Originalrechnung als storniert markiert.`)) stornoInvoice.mutate(r); }}>
                        <Ban className="w-3.5 h-3.5" />
                    </Button>
                )}
            </div>
        );
    };

    const offerActions = (r) => {
        if (['Rechnung erstellt', 'Abgelehnt'].includes(r.status)) return null;
        return (
            <div className="flex flex-wrap gap-1.5 justify-end">
                <Button variant="outline" size="sm" className="h-7 text-[11px] gap-1" onClick={() => downloadPdf('offer', r, company)}>
                    <FileText className="w-3 h-3" /> PDF
                </Button>
                {r.status === 'Entwurf' && (
                    <Button variant="outline" size="sm" className="h-7 text-[11px] gap-1" onClick={() => updateOffer.mutate({ id: r.id, data: { status: 'Gesendet' } })}>
                        <Send className="w-3 h-3" /> Gesendet
                    </Button>
                )}
                {['Gesendet', 'Bestaetigt', 'Bestätigt', 'Angenommen'].includes(r.status) && (
                    <Button size="sm" className="h-7 text-[11px] gap-1" onClick={() => setConfirmOffer(r)}>
                        <ArrowRightLeft className="w-3 h-3" /> Zur Rechnung
                    </Button>
                )}
                <Button variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => updateOffer.mutate({ id: r.id, data: { status: 'Abgelehnt' } })}>
                    Abgelehnt
                </Button>
            </div>
        );
    };

    // Konto-Anzeige für Rechnungsliste (Name + letzte 4 IBAN-Stellen)
    const invoiceAccountLabel = (r) => {
        const acc = r.bank_account_id ? bankAccounts.find(a => a.id === r.bank_account_id) : null;
        const name = r.bank_name_snapshot || acc?.name || '';
        const iban = r.iban_snapshot || acc?.iban || '';
        return name ? `${name}${iban ? ` · ${ibanLast4(iban)}` : ''}` : '';
    };

    const list = tab === 'invoices' ? invoices : offers;

    return (
        <div className="min-h-screen bg-background pb-24 md:pb-8">
            <div className="max-w-lg mx-auto px-5 py-5 space-y-3">

                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h1 className="page-title">Außenaufträge</h1>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Angebote & Rechnungen — externe Events, Werbekostenzuschüsse
                        </p>
                    </div>
                    <Button onClick={() => openNew(tab === 'invoices' ? 'invoice' : 'offer')} className="shrink-0">
                        <Plus className="w-4 h-4 mr-1.5" />
                        Neu
                    </Button>
                </div>

                {/* Kennzahlen */}
                <div className="grid grid-cols-2 gap-2">
                    <div className="bg-secondary/40 rounded-xl p-3">
                        <p className="text-lg font-bold text-foreground">{eur(openSum)} €</p>
                        <p className="text-[10px] text-muted-foreground mt-0.5">Offene Rechnungen ({openInvoices.length})</p>
                    </div>
                    <div className="bg-secondary/40 rounded-xl p-3">
                        <p className="text-lg font-bold text-foreground">{openOfferList.length}</p>
                        <p className="text-[10px] text-muted-foreground mt-0.5">Offene Angebote</p>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex p-1 rounded-xl bg-secondary/50 border border-border/50">
                    {[
                        { key: 'invoices', label: `Rechnungen (${invoices.length})` },
                        { key: 'offers', label: `Angebote (${offers.length})` },
                    ].map(t => (
                        <button
                            key={t.key}
                            onClick={() => setTab(t.key)}
                            className={cn('flex-1 py-2 rounded-lg text-sm font-medium transition-all',
                                tab === t.key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>

                {/* Liste */}
                {list.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground">
                        <ReceiptText className="w-8 h-8 mx-auto mb-2 opacity-40" />
                        <p className="text-sm">Noch keine {tab === 'invoices' ? 'Rechnungen' : 'Angebote'}</p>
                        <p className="text-xs mt-1 opacity-70">Erstelle das erste mit „Neu"</p>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {list.map(r => {
                            const isInvoice = tab === 'invoices';
                            const number = isInvoice ? r.invoice_number : r.offer_number;
                            const recipient = r.category === CAT_WKZ ? (r.supplier_name || 'Lieferant') : (r.customer_name || 'Kunde');
                            const dateVal = r.invoice_date || r.offer_date;
                            const status = isInvoice
                                ? (r.doc_status === 'Storniert' ? 'Storniert' : (r.payment_status === 'bezahlt' ? 'bezahlt' : (r.doc_status === 'Gesendet' ? 'offen' : (r.doc_status || 'Entwurf'))))
                                : r.status;
                            return (
                                <div key={r.id} className={cn('rounded-xl border bg-card border-border/50 p-4 space-y-3',
                                    isInvoice && r.doc_status === 'Storniert' && 'opacity-60')}>
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold text-foreground truncate">{number || '— ohne Nummer'}</p>
                                            <p className="text-xs text-muted-foreground mt-0.5 truncate">
                                                {recipient}{dateVal ? ` · ${format(parseISO(dateVal), 'dd.MM.yyyy', { locale: de })}` : ''}
                                            </p>
                                            {r.category === CAT_WKZ && (
                                                <span className="inline-block mt-1 text-[10px] font-medium text-status-warn dark:text-status-warn">WKZ</span>
                                            )}
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="text-sm font-bold text-foreground">{eur(r.amount_gross)} €</p>
                                            <div className="mt-1"><StatusBadge status={status} /></div>
                                        </div>
                                    </div>
                                    {r.positions && r.positions.length > 0 && (
                                        <p className="text-[11px] text-muted-foreground truncate">
                                            {r.positions.map(p => p.description).filter(Boolean).join(' · ')}
                                        </p>
                                    )}
                                    {isInvoice && invoiceAccountLabel(r) && (
                                        <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                                            <Landmark className="w-2.5 h-2.5 shrink-0" />
                                            <span className="truncate">{invoiceAccountLabel(r)}</span>
                                        </p>
                                    )}
                                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/30">
                                        <Button variant="ghost" size="sm" className="h-7 text-[11px] gap-1 text-muted-foreground" onClick={() => openEdit(isInvoice ? 'invoice' : 'offer', r)}>
                                            <Pencil className="w-3 h-3" /> Bearbeiten
                                        </Button>
                                        {isInvoice ? invoiceActions(r) : offerActions(r)}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* ── Formular-Dialog ──────────────────────────────────────────────── */}
            <Dialog open={!!editing} onOpenChange={(o) => { if (!o) { setEditing(null); setRecord(null); } }}>
                <DialogContent className="sm:max-w-lg max-h-[88vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>
                            {record?.id ? 'Bearbeiten' : 'Neu'}: {editing === 'invoice' ? 'Rechnung' : 'Angebot'}
                            {record?.id && record[editing === 'invoice' ? 'invoice_number' : 'offer_number'] && (
                                <span className="text-muted-foreground font-normal"> ({record[editing === 'invoice' ? 'invoice_number' : 'offer_number']})</span>
                            )}
                        </DialogTitle>
                    </DialogHeader>

                    {record && (
                        <form onSubmit={handleSubmit} className="space-y-4">
                            {/* Kategorie */}
                            <div className="space-y-1.5">
                                <Label>Art</Label>
                                <Select value={record.category} onValueChange={(v) => setField('category', v)}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={CAT_EVENT}>Externer Event (Bar-Service)</SelectItem>
                                        <SelectItem value={CAT_WKZ}>Werbekostenzuschuss (WKZ)</SelectItem>
                                        {editing === 'invoice' && (
                                            <SelectItem value={CAT_GUTSCHEIN}>Gutschein-Verkauf</SelectItem>
                                        )}
                                    </SelectContent>
                                </Select>
                            </div>

                            {/* Empfänger */}
                            {record.category === CAT_WKZ ? (
                                <>
                                    <div className="space-y-1.5">
                                        <Label>Lieferant / Brauerei *</Label>
                                        <Select
                                            value={record.supplier_name || ''}
                                            onValueChange={(v) => {
                                                const sup = suppliers.find(s => s.name === v);
                                                setField('supplier_name', v);
                                                setField('supplier_id', sup?.id || '');
                                            }}
                                        >
                                            <SelectTrigger><SelectValue placeholder="Lieferant wählen" /></SelectTrigger>
                                            <SelectContent>
                                                {suppliers.map(s => (
                                                    <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                        {suppliers.length === 0 && (
                                            <p className="text-[11px] text-muted-foreground">Keine Lieferanten angelegt — Name manuell unten bei Notizen hinterlegbar.</p>
                                        )}
                                    </div>
                                    <AddressFields record={record} setField={setField} />
                                    <RecipientExtraFields record={record} setField={setField} company={company} />
                                </>
                            ) : (
                                <>
                                    <div className="space-y-1.5">
                                        <Label>Kunde / Veranstalter *</Label>
                                        <Textarea
                                            value={record.customer_name || ''}
                                            onChange={(e) => setField('customer_name', e.target.value)}
                                            placeholder={"z.B. Stadtfest e.V.\nHerr Müller, Vorstand"}
                                            rows={2}
                                            className="resize-none"
                                            required
                                        />
                                    </div>
                                    <AddressFields record={record} setField={setField} />
                                    <RecipientExtraFields record={record} setField={setField} company={company} />
                                </>
                            )}

                            {/* Event-Bezug (optional) */}
                            <div className="space-y-1.5">
                                <Label>Event-Bezug (optional)</Label>
                                <Select
                                    value={record.linked_event_id || 'none'}
                                    onValueChange={(v) => setField('linked_event_id', v === 'none' ? '' : v)}
                                >
                                    <SelectTrigger><SelectValue placeholder="Ohne Event" /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">Ohne Event</SelectItem>
                                        {events.map(ev => (
                                            <SelectItem key={ev.id} value={ev.id}>
                                                {ev.title?.trim()} {ev.date ? `(${format(parseISO(ev.date), 'dd.MM.yyyy')})` : ''}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            {/* Außeneinsatz-Bezug (nur Angebote, optional) */}
                            {editing === 'offer' && (
                                <div className="space-y-1.5">
                                    <Label>Außeneinsatz (optional)</Label>
                                    <Select
                                        value={record.external_job_id || 'none'}
                                        onValueChange={(v) => setField('external_job_id', v === 'none' ? '' : v)}
                                    >
                                        <SelectTrigger><SelectValue placeholder="Ohne Außeneinsatz" /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="none">Ohne Außeneinsatz</SelectItem>
                                            {externalJobs
                                                .filter(j => !j.offer_id || j.id === record.external_job_id)
                                                .map(j => (
                                                    <SelectItem key={j.id} value={j.id}>
                                                        {j.customer_name || 'Ohne Kunden'}
                                                        {j.event_name ? ` · ${j.event_name}` : ''}
                                                        {j.event_date ? ` (${format(parseISO(j.event_date), 'dd.MM.yyyy')})` : ''}
                                                    </SelectItem>
                                                ))}
                                        </SelectContent>
                                    </Select>
                                    {externalJobs.filter(j => !j.offer_id || j.id === record.external_job_id).length === 0 && (
                                        <p className="text-[11px] text-muted-foreground">Alle Außeneinsätze haben bereits ein Angebot.</p>
                                    )}
                                </div>
                            )}

                            {/* Positionen — Kalkulation fuer Angebote, einfach fuer Rechnungen */}
                            {editing === 'offer' ? (
                                <OfferCalculation
                                    record={record}
                                    setField={setField}
                                    setPosition={setPosition}
                                    addPosition={addPosition}
                                    removePosition={removePosition}
                                />
                            ) : (
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <Label>Positionen *</Label>
                                        <Button type="button" variant="outline" size="sm" className="h-7 text-[11px]" onClick={addPosition}>
                                            <Plus className="w-3 h-3 mr-1" /> Position
                                        </Button>
                                    </div>
                                    {record.positions.map((p, i) => (
                                        <div key={i} className="flex gap-1.5 items-start">
                                            <div className="flex-1 space-y-1.5">
                                                <Textarea
                                                    value={p.description}
                                                    onChange={(e) => setPosition(i, 'description', e.target.value)}
                                                    placeholder={"z.B. Bar-Service 6h inkl. 2 Barkeeper\n(Zeilenumbruch mit Enter)"}
                                                    rows={2}
                                                    className="resize-none min-h-0"
                                                />
                                                <div className="flex gap-1.5">
                                                    <Input
                                                        type="number"
                                                        step="0.01"
                                                        value={p.quantity}
                                                        onChange={(e) => setPosition(i, 'quantity', e.target.value)}
                                                        placeholder="Soll"
                                                        className="w-20"
                                                        title="Soll-Menge (laut Angebot)"
                                                    />
                                                    {record.category !== CAT_GUTSCHEIN && (
                                                        <Input
                                                            type="number"
                                                            step="0.01"
                                                            value={p.actual_quantity ?? ''}
                                                            onChange={(e) => setPosition(i, 'actual_quantity', e.target.value)}
                                                            placeholder="Ist"
                                                            className="w-20"
                                                            title="Tatsächlich verbrauchte/gelieferte Menge"
                                                        />
                                                    )}
                                                    <div className="relative flex-1">
                                                        <Euro className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground" />
                                                        <Input
                                                            type="number"
                                                            step="0.01"
                                                            value={p.unit_price}
                                                            onChange={(e) => setPosition(i, 'unit_price', e.target.value)}
                                                            placeholder="Einzelpreis"
                                                            className="pl-7"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                            <Button type="button" variant="ghost" size="sm" className="w-7 h-7 p-0 text-muted-foreground hover:text-destructive shrink-0" onClick={() => removePosition(i)}>
                                                <X className="w-3.5 h-3.5" />
                                            </Button>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Personal-Block (nur Rechnungen, nicht beim Gutschein-Verkauf) — Arbeitsstunden × Stundensatz */}
                            {editing === 'invoice' && record.category !== CAT_GUTSCHEIN && (
                                <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 space-y-2.5">
                                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
                                        <Users className="w-3.5 h-3.5" />
                                        PERSONAL VOR ORT
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div className="space-y-1">
                                            <Label className="text-[10px] text-muted-foreground">Arbeitsstunden</Label>
                                            <Input
                                                type="number"
                                                step="0.25"
                                                value={record.staff_hours ?? ''}
                                                onChange={(e) => setField('staff_hours', e.target.value ? Number(e.target.value) : null)}
                                                placeholder="z.B. 12"
                                                className="h-8 text-sm"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[10px] text-muted-foreground">Stundensatz (€/Std)</Label>
                                            <Input
                                                type="number"
                                                step="0.5"
                                                value={record.staff_hourly_rate ?? ''}
                                                onChange={(e) => setField('staff_hourly_rate', e.target.value ? Number(e.target.value) : null)}
                                                placeholder="z.B. 18"
                                                className="h-8 text-sm"
                                            />
                                        </div>
                                    </div>
                                    {(Number(record.staff_hours) || 0) > 0 && (Number(record.staff_hourly_rate) || 0) > 0 && (
                                        <p className="text-[11px] text-muted-foreground text-right">
                                            Personalkosten gesamt: <span className="font-semibold text-foreground">
                                                {eur((Number(record.staff_hours) || 0) * (Number(record.staff_hourly_rate) || 0))} €
                                            </span>
                                        </p>
                                    )}
                                </div>
                            )}

                            {/* Bankkonto-Auswahl (nur Rechnungen) */}
                            {editing === 'invoice' && (
                                <BankAccountSelect
                                    value={record.bank_account_id ?? ''}
                                    onChange={(v) => setField('bank_account_id', v)}
                                    bankAccounts={bankAccounts}
                                    company={company}
                                />
                            )}

                            {/* Datum + Steuersatz */}
                            <div className="grid grid-cols-2 gap-3">
                                {editing === 'invoice' ? (
                                    <>
                                        <div className="space-y-1.5">
                                            <Label>Rechnungsdatum *</Label>
                                            <Input type="date" value={record.invoice_date || ''} onChange={(e) => setField('invoice_date', e.target.value)} required />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label>Leistung</Label>
                                            <Select
                                                value={record.service_date_type || 'Einzel'}
                                                onValueChange={(v) => setField('service_date_type', v)}
                                            >
                                                <SelectTrigger><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="Einzel">Einzelnes Datum</SelectItem>
                                                    <SelectItem value="Zeitraum">Zeitraum (von – bis)</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label>{record.service_date_type === 'Zeitraum' ? 'Leistung von' : 'Leistungsdatum'}</Label>
                                            <Input type="date" value={record.service_date || ''} onChange={(e) => setField('service_date', e.target.value)} />
                                        </div>
                                        {record.service_date_type === 'Zeitraum' && (
                                            <div className="space-y-1.5">
                                                <Label>Leistung bis</Label>
                                                <Input type="date" value={record.service_date_end || ''} onChange={(e) => setField('service_date_end', e.target.value)} />
                                            </div>
                                        )}
                                        <div className="space-y-1.5">
                                            <Label>Zahlbar bis</Label>
                                            <Input type="date" value={record.due_date || ''} onChange={(e) => setField('due_date', e.target.value)} />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label>DATEV-Konto</Label>
                                            <Input value={record.datev_account || ''} onChange={(e) => setField('datev_account', e.target.value)} placeholder={DEFAULT_ACCOUNT[record.category]} />
                                        </div>
                                    </>
                                ) : (
                                                                    <>
                                                                        <div className="space-y-1.5">
                                                                            <Label>Angebotsdatum *</Label>
                                                                            <Input type="date" value={record.offer_date || ''} onChange={(e) => setField('offer_date', e.target.value)} required />
                                                                        </div>
                                                                        <div className="space-y-1.5">
                                                                            <Label>Gültig bis</Label>
                                                                            <Input type="date" value={record.valid_until || ''} onChange={(e) => setField('valid_until', e.target.value)} />
                                                                        </div>
                                                                        {/* Leistungszeitraum — auch für Angebote (§14 UStG-Pflichtangabe) */}
                                                                        <div className="space-y-1.5">
                                                                            <Label>Leistung</Label>
                                                                            <Select
                                                                                value={record.service_date_type || 'Einzel'}
                                                                                onValueChange={(v) => setField('service_date_type', v)}
                                                                            >
                                                                                <SelectTrigger><SelectValue /></SelectTrigger>
                                                                                <SelectContent>
                                                                                    <SelectItem value="Einzel">Einzelnes Datum</SelectItem>
                                                                                    <SelectItem value="Zeitraum">Zeitraum (von – bis)</SelectItem>
                                                                                </SelectContent>
                                                                            </Select>
                                                                        </div>
                                                                        <div className="space-y-1.5">
                                                                            <Label>{record.service_date_type === 'Zeitraum' ? 'Leistung von' : 'Leistungsdatum'}</Label>
                                                                            <Input type="date" value={record.service_date || ''} onChange={(e) => setField('service_date', e.target.value)} />
                                                                        </div>
                                                                        {record.service_date_type === 'Zeitraum' && (
                                                                            <div className="space-y-1.5">
                                                                                <Label>Leistung bis</Label>
                                                                                <Input type="date" value={record.service_date_end || ''} onChange={(e) => setField('service_date_end', e.target.value)} />
                                                                            </div>
                                                                        )}
                                                                    </>
                                                                )}
                                                                <div className="space-y-1.5">
                                                                    <Label>Umsatzsteuer</Label>
                                    <Select value={String(record.tax_rate)} onValueChange={(v) => setField('tax_rate', Number(v))}>
                                        <SelectTrigger><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="19">19 %</SelectItem>
                                            <SelectItem value="7">7 %</SelectItem>
                                            <SelectItem value="0">0 %</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            {/* Notizen */}
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <Label>Notizen</Label>
                                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={!!record.notes_public}
                                            onChange={(e) => setField('notes_public', e.target.checked)}
                                            className="w-3.5 h-3.5 rounded border-border accent-primary"
                                        />
                                        Auf PDF sichtbar
                                    </label>
                                </div>
                                <Input value={record.notes || ''} onChange={(e) => setField('notes', e.target.value)} placeholder="Absprachen, Ansprechpartner,…" />
                                {record.notes_public && (
                                    <p className="text-[10px] text-primary/80">Diese Notiz wird auf dem PDF für den Empfänger sichtbar.</p>
                                )}
                            </div>

                            {/* Summen */}
                            <div className="rounded-xl bg-secondary/40 border border-border/50 p-3.5 space-y-1 text-sm">
                                <div className="flex justify-between text-muted-foreground">
                                    <span>Netto</span><span>{eur(totals.net)} &euro;</span>
                                </div>
                                <div className="flex justify-between text-muted-foreground">
                                    <span>USt {record.tax_rate} %</span><span>{eur(totals.vat)} &euro;</span>
                                </div>
                                <div className="flex justify-between font-bold text-foreground pt-1 border-t border-border/50">
                                    <span>Gesamt</span><span>{eur(totals.gross)} &euro;</span>
                                </div>
                                {editing === 'invoice' && totals.staffCost > 0 && (
                                    <div className="flex justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/30">
                                        <span>Personalkosten (intern)</span>
                                        <span>{eur(totals.staffCost)} &euro;</span>
                                    </div>
                                )}
                                {editing === 'offer' && totals.wareneinsatz > 0 && (
                                    <>
                                        <div className="flex justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/30">
                                            <span>Wareneinsatz (intern)</span>
                                            <span>{eur(totals.wareneinsatz)} &euro;</span>
                                        </div>
                                        <div className="flex justify-between text-[11px]">
                                            <span className="text-muted-foreground">Deckungsbeitrag</span>
                                            <span className={totals.db >= 0 ? 'text-status-ok dark:text-status-ok' : 'text-destructive'}>
                                                {eur(totals.db)} &euro; ({(totals.marge * 100).toFixed(1)}%)
                                            </span>
                                        </div>
                                    </>
                                )}
                            </div>

                            <div className="flex gap-2 pt-1">
                                <Button type="button" variant="outline" className="flex-1" onClick={() => { setEditing(null); setRecord(null); }}>
                                    Abbrechen
                                </Button>
                                <Button type="submit" className="flex-1" disabled={saveInvoice.isPending || saveOffer.isPending}>
                                    Speichern
                                </Button>
                            </div>
                            {record.id && (
                                <p className="text-[10px] text-muted-foreground text-center">
                                    Nummer {record[editing === 'invoice' ? 'invoice_number' : 'offer_number']} bleibt beim Bearbeiten erhalten.
                                </p>
                            )}
                        </form>
                    )}
                </DialogContent>
            </Dialog>

            {/* ── Verbrauchs-Bestätigung vor Rechnungserstellung ─────────────── */}
            <ConsumptionConfirmModal
                offer={confirmOffer}
                open={!!confirmOffer}
                bankAccounts={bankAccounts}
                company={company}
                onClose={() => { if (!convertOffer.isPending) setConfirmOffer(null); }}
                onConfirm={(rows, bankAccountId) => {
                    const acc = bankAccountId ? bankAccounts.find(a => a.id === bankAccountId) : null;
                    convertOffer.mutate({ offer: confirmOffer, rows, bankAccountId, bankAccount: acc });
                }}
                isPending={convertOffer.isPending}
            />
        </div>
    );
}