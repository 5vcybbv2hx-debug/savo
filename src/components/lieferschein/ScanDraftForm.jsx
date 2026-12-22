import React from 'react';
import { AlertTriangle, ExternalLink, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import SmartCombobox from '@/components/ui/SmartCombobox';
import ReviewTable from './ReviewTable';
import ReturnSection from './ReturnSection';

const DOC_TYPES = {
  lieferschein: { label: 'Lieferschein', className: 'bg-status-ok/15 text-status-ok dark:text-status-ok' },
  leergut: { label: 'Leergut / Rückgabe', className: 'bg-status-warn/15 text-status-warn dark:text-status-warn' },
  rechnung: { label: 'Rechnung', className: 'bg-primary/15 text-primary dark:text-primary' },
  unbekannt: { label: 'Typ unklar', className: 'bg-muted text-muted-foreground' },
};

/** Prüfbereich: Kopfdaten des Lieferscheins, Positionen und Buchen. */
export default function ScanDraftForm({
  draft,
  suppliers,
  articles,
  openItems,
  isBooking,
  onSupplierChange,
  onFieldChange,
  onChangePosition,
  onRemovePosition,
  onChangeReturn,
  onRemoveReturn,
  onCreateArticle,
  onBook,
  onDiscard,
}) {
  const wareCount = draft.positions?.length || 0;
  const returnCount = draft.return_positions?.length || 0;
  const docType = DOC_TYPES[draft.document_type] || DOC_TYPES.lieferschein;
  const unclearCount = (draft.positions || [])
    .filter((p) => !p.article_id || p.match_quality !== 'sicher').length;
  // Plausibilitätsgrenze: unüblich hohe Menge muss vor dem Buchen bestätigt werden.
  const flagged = (draft.positions || []).filter((p) => p.plausibility?.flagged);
  const [plausibilityConfirmed, setPlausibilityConfirmed] = React.useState(false);
  const bookBlocked = flagged.length > 0 && !plausibilityConfirmed;

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-status-warn/30 bg-status-warn/10 px-3 py-2">
        <p className="text-[11px] font-medium text-status-warn dark:text-status-warn">
          {unclearCount > 0
            ? `Prüfung nötig: ${unclearCount} Position${unclearCount === 1 ? '' : 'en'} nicht eindeutig zugeordnet`
            : 'Prüfung nötig: Angaben zum Beleg unvollständig'}
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${docType.className}`}>{docType.label}</span>
          <span className="text-[11px] text-muted-foreground">
            {wareCount} Position{wareCount === 1 ? '' : 'en'} Ware
            {returnCount > 0 ? ` · ${returnCount} Leergut` : ''}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label className="text-xs">Lieferant</Label>
            <SmartCombobox
              value={draft.supplier_name}
              onChange={onSupplierChange}
              options={suppliers.map((s) => s.name).filter(Boolean)}
              placeholder="Lieferant wählen…"
              allowCreate
            />
          </div>
          <div>
            <Label className="text-xs">Lieferschein-Nr.</Label>
            <Input
              value={draft.delivery_note_number}
              onChange={(e) => onFieldChange({ delivery_note_number: e.target.value })}
              placeholder="z. B. 123456"
            />
          </div>
          <div>
            <Label className="text-xs">Lieferdatum</Label>
            <Input
              type="date"
              value={draft.delivery_date || ''}
              onChange={(e) => onFieldChange({ delivery_date: e.target.value })}
            />
          </div>
        </div>
        {(draft.file_urls?.length > 0 || draft.file_url) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {(draft.file_urls?.length ? draft.file_urls : [draft.file_url]).map((url, i) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Seite {i + 1}
              </a>
            ))}
            {draft.page_count > 1 && (
              <span className="text-[11px] text-muted-foreground">· {draft.page_count} Seiten, ein Beleg</span>
            )}
          </div>
        )}

        {draft.missing_pages?.length > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-status-warn/30 bg-status-warn/10 p-2.5">
            <AlertTriangle className="w-4 h-4 text-status-warn shrink-0 mt-0.5" />
            <p className="text-xs font-medium text-status-warn dark:text-status-warn">
              {draft.missing_pages.map((page) => `Seite ${page} nicht erkannt`).join(' · ')}
              {' '}– bitte Positionen manuell ergänzen oder Seite neu aufnehmen.
            </p>
          </div>
        )}
      </div>

      {draft.document_type === 'leergut' && (
        <div className="rounded-xl border border-status-warn/30 bg-status-warn/10 p-2.5 text-xs font-medium text-status-warn dark:text-status-warn">
          Auf diesem Beleg ist nur Leergut/Rückgabe erkannt – es wird kein Wareneingang gebucht.
        </div>
      )}

      <ReviewTable
        positions={draft.positions}
        articles={articles}
        openItems={openItems}
        onChange={onChangePosition}
        onRemove={onRemovePosition}
        onCreateArticle={onCreateArticle}
      />

      <ReturnSection
        positions={draft.return_positions}
        onChange={onChangeReturn}
        onRemove={onRemoveReturn}
      />

      {flagged.length > 0 && (
        <div className="rounded-xl border border-status-warn/30 bg-status-warn/10 p-3 space-y-2">
          <p className="text-xs font-bold text-status-warn dark:text-status-warn inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            Plausibilitätsgrenze überschritten: {flagged.length} Position{flagged.length === 1 ? '' : 'en'}
          </p>
          <ul className="space-y-1">
            {flagged.map((p, i) => (
              <li key={p._key || i} className="text-[11px] text-foreground num">
                {p.article_name || p.raw_text}: {String(p.quantity_packages ?? p.quantity ?? '').replace('.', ',')} {p.unit || p.unit_code}
                {' '}— Grenze {Math.round(p.plausibility.limit)} (20 × üblich {Math.round(p.plausibility.usual)})
              </li>
            ))}
          </ul>
          <label className="flex items-start gap-2 cursor-pointer">
            <Checkbox
              checked={plausibilityConfirmed}
              onCheckedChange={(v) => setPlausibilityConfirmed(v === true)}
              className="mt-0.5"
            />
            <span className="text-[11px] font-semibold text-foreground">
              Mengen geprüft — diese Positionen trotzdem buchen
            </span>
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {returnCount > 0 && (
          <span className="mr-auto text-[11px] font-semibold text-muted-foreground">
            {returnCount} Position{returnCount === 1 ? '' : 'en'} Leergut (nicht gebucht)
          </span>
        )}
        <button
          type="button"
          onClick={onDiscard}
          disabled={isBooking}
          className="h-11 px-4 rounded-xl bg-secondary text-sm font-semibold text-foreground disabled:opacity-50"
        >
          Verwerfen
        </button>
        <button
          type="button"
          onClick={onBook}
          disabled={isBooking || bookBlocked}
          className="h-11 px-5 rounded-xl bg-primary text-primary-foreground text-sm font-bold disabled:opacity-50 inline-flex items-center gap-2"
        >
          {isBooking && <Loader2 className="w-4 h-4 animate-spin" />}
          {wareCount > 0
            ? `${wareCount} Position${wareCount === 1 ? '' : 'en'} Ware buchen`
            : 'Leergut-Beleg speichern'}
        </button>
      </div>
    </div>
  );
}