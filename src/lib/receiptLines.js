/**
 * Belegpositionen dauerhaft am Beleg sichern (ReceiptLine).
 *
 * Bis jetzt lagen die ausgelesenen Positionen nur im Dialog. Für PDF und
 * Statistik müssen sie am gespeicherten Beleg hängen.
 */
import { base44 } from '@/api/base44Client';
import { lineUnitsPerPack, lineUnitPriceNet, NON_ARTICLE_KINDS } from '@/lib/receiptMeta';
import { rememberSupplierArticleName } from '@/lib/supplierArticleNames';

const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const key = s => String(s || '').toLowerCase().trim();

/** Prüfliste (buildLineDecisions) → Sätze im Format der ReceiptLine-Entität. */
export function linesFromDecisions(receipt, decisions = []) {
    const base = {
        receipt_id: receipt?.id || '',
        receipt_number: receipt?.receipt_number || '',
        receipt_date: receipt?.receipt_date || '',
        supplier_name: receipt?.supplier_name || '',
    };

    return (decisions || []).map(({ line, article_id, unit_price_net }) => {
        const kind = NON_ARTICLE_KINDS.includes(line?.line_kind) ? line.line_kind : 'artikel';
        const units = lineUnitsPerPack(line);
        const quantity = Number(line?.quantity) || 0;
        const unitPrice = unit_price_net != null ? Number(unit_price_net) : lineUnitPriceNet(line);
        const net = line?.line_total_net != null
            ? Number(line.line_total_net)
            : quantity * units * unitPrice;

        return {
            ...base,
            supplier_article_no: line?.supplier_article_number || '',
            description: line?.description || '',
            article_id: article_id || '',
            group: line?.group || line?.category || receipt?.category || '',
            quantity: quantity || null,
            unit: line?.unit || '',
            unit_size: units,
            unit_price_net: round2(unitPrice),
            line_net: round2(net),
            tax_rate: line?.tax_rate ?? receipt?.tax_rate ?? null,
            is_deposit: kind === 'pfand',
            is_non_goods: kind !== 'artikel' && kind !== 'pfand',
            match_status: article_id ? 'zugeordnet' : 'offen',
        };
    });
}

/** Liest die gespeicherten Positionen eines Belegs. */
export async function loadReceiptLines(receiptId) {
    if (!receiptId) return [];
    const res = await base44.entities.ReceiptLine.filter({ receipt_id: receiptId });
    return Array.isArray(res) ? res : (res?.items ?? []);
}

/**
 * Ersetzt die Positionen eines Belegs.
 * Manuelle Artikelzuordnungen (gleiche Bezeichnung) bleiben erhalten.
 */
export async function saveReceiptLines(receipt, decisions = []) {
    const rows = linesFromDecisions(receipt, decisions);
    if (!receipt?.id || rows.length === 0) return;

    const existing = await loadReceiptLines(receipt.id);
    const assigned = new Map(
        existing.filter(l => l.article_id).map(l => [key(l.description), l.article_id])
    );

    const merged = rows.map(row => {
        const articleId = row.article_id || assigned.get(key(row.description)) || '';
        return { ...row, article_id: articleId, match_status: articleId ? 'zugeordnet' : 'offen' };
    });

    if (existing.length > 0) {
        await base44.entities.ReceiptLine.deleteMany({ receipt_id: receipt.id });
    }
    await base44.entities.ReceiptLine.bulkCreate(merged);

    // Manuell zugeordnete Positionen: abweichende Lieferantenbezeichnung am Artikel merken
    const manual = (decisions || []).filter(d => d.article_id && d.match_source === 'manuell');
    for (const decision of manual) {
        const article = await base44.entities.Article.get(decision.article_id);
        if (article) await rememberSupplierArticleName(article, decision.line, receipt?.supplier_name);
    }
}