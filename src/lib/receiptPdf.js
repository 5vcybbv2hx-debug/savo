/**
 * PDF eines Belegs — Kopfdaten plus Belegpositionen.
 *
 * Zweck: ein Beleg, der sich abheften und beim wöchentlichen Buchen Zeile für
 * Zeile nachvollziehen lässt. Gleiche Gestaltungssprache wie invoicePdf
 * (ruhiges Layout, ein Akzentton, keine Farbflächen im Kopf).
 */
import { jsPDF } from 'jspdf';
import { format } from 'date-fns';
import { UNIT_LABELS, kindLabel, parseReceiptMeta } from '@/lib/receiptMeta';
import { loadImageWithSize } from '@/lib/invoicePdf';

const BLUE = [0, 153, 219];         // SAVO-Akzent
const BLUE_DARK = [0, 110, 160];
const GRAY = [110, 110, 116];
const GRAY_LIGHT = [238, 238, 240];
const INK = [30, 30, 32];

const MARGIN_L = 18, MARGIN_R = 192;
const X_DESC = 27, X_QTY = 118, X_UNIT = 150, X_SUM = MARGIN_R;

const eur = n => (Number(n) || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = n => (Number(n) || 0).toLocaleString('de-DE', { maximumFractionDigits: 2 });

const dateDe = value => {
    if (!value) return '—';
    const d = new Date(value);
    return isNaN(d.getTime()) ? String(value) : format(d, 'dd.MM.yyyy');
};

const isGoods = line => !line?.is_deposit && !line?.is_non_goods;

const lineNet = line => {
    if (line?.line_net != null) return Number(line.line_net) || 0;
    return (Number(line?.quantity) || 0) * (Number(line?.unit_size) || 1) * (Number(line?.unit_price_net) || 0);
};

/** Summen aus Positionen; Kopfbeträge des Belegs haben Vorrang. */
export function receiptTotals(receipt, lines = []) {
    const goods = lines.filter(isGoods).reduce((s, l) => s + lineNet(l), 0);
    const deposit = lines.filter(l => l?.is_deposit).reduce((s, l) => s + lineNet(l), 0);
    const positions = lines.reduce((s, l) => s + lineNet(l), 0);

    const net = receipt?.amount_net != null ? Number(receipt.amount_net) : positions;
    const gross = receipt?.amount_gross != null
        ? Number(receipt.amount_gross)
        : net * (1 + (Number(receipt?.tax_rate) || 0) / 100);
    const tax = receipt?.tax_amount != null ? Number(receipt.tax_amount) : gross - net;

    return { goods, deposit, positions, net, tax, gross };
}

const qtyLabel = line => {
    const unit = UNIT_LABELS[line?.unit] || line?.unit || '';
    const parts = [qty(line?.quantity)];
    if (unit) parts.push(unit);
    if (Number(line?.unit_size) > 1) parts.push(`(${qty(line.unit_size)}er)`);
    return parts.join(' ');
};

export async function downloadReceiptPdf(receipt, lines = [], company) {
    const doc = new jsPDF('p', 'mm', 'a4');
    const meta = parseReceiptMeta(receipt);
    const totals = receiptTotals(receipt, lines);

    // ── Kopf ─────────────────────────────────────────────────────────────────
    const logo = company?.logo_url ? await loadImageWithSize(company.logo_url) : null;
    let logoW = 0, logoH = 0;
    if (logo) {
        const ratio = logo.width / logo.height;
        logoH = 15;
        logoW = logoH * ratio;
        if (logoW > 34) { logoW = 34; logoH = logoW / ratio; }
    }
    if (logo) {
        try { doc.addImage(logo.dataUrl, 'PNG', MARGIN_L, 14, logoW, logoH); } catch { /* nur Text */ }
    }

    const textX = MARGIN_L + (logo ? logoW + 6 : 0);
    doc.setTextColor(...INK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(company?.company_name || 'SAVO', textX, 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...GRAY);
    const subLine = [company?.street, [company?.postal_code, company?.city].filter(Boolean).join(' ')]
        .filter(Boolean).join(', ');
    if (subLine) doc.text(subLine, textX, 25.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.setTextColor(...BLUE);
    doc.text('BELEG', MARGIN_R, 20, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...GRAY);
    doc.text(`Nr. ${receipt?.receipt_number || '—'}`, MARGIN_R, 26, { align: 'right' });
    doc.text(`Datum: ${dateDe(receipt?.receipt_date)}`, MARGIN_R, 31, { align: 'right' });
    doc.text(`Art: ${kindLabel(meta.kind)}`, MARGIN_R, 36, { align: 'right' });

    doc.setDrawColor(...BLUE);
    doc.setLineWidth(0.5);
    doc.line(MARGIN_L, 41, MARGIN_R, 41);

    // ── Lieferant + Belegdaten ───────────────────────────────────────────────
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...BLUE_DARK);
    doc.text('LIEFERANT', MARGIN_L, 51);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...INK);
    const supplierLines = doc.splitTextToSize(String(receipt?.supplier_name || 'Unbekannt'), 100);
    supplierLines.forEach((l, i) => doc.text(l, MARGIN_L, 57 + i * 5));

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...GRAY);
    let ry = 62.5 + (supplierLines.length - 1) * 5;
    const infoLines = [
        receipt?.category ? `Kategorie: ${receipt.category}` : null,
        receipt?.payment_method ? `Zahlungsart: ${receipt.payment_method}` : null,
        receipt?.due_date ? `Fällig: ${dateDe(receipt.due_date)}` : null,
        receipt?.status ? `Status: ${receipt.status.replace(/_/g, ' ')}` : null,
    ].filter(Boolean);
    infoLines.forEach(l => { doc.text(l, MARGIN_L, ry); ry += 4.6; });

    // Betragsblock rechts — Netto/MwSt/Brutto des Belegs
    let by = 57;
    const amountRow = (label, value, bold = false) => {
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.setFontSize(bold ? 10.5 : 9);
        doc.setTextColor(...(bold ? INK : GRAY));
        doc.text(label, 155, by, { align: 'right' });
        doc.text(`${eur(value)} EUR`, MARGIN_R, by, { align: 'right' });
        by += bold ? 6 : 4.8;
    };
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...BLUE_DARK);
    doc.text('BETRÄGE', 155, 51, { align: 'right' });
    amountRow('Netto', totals.net);
    amountRow(`MwSt ${receipt?.tax_rate ?? 19}%`, totals.tax);
    amountRow('Brutto', totals.gross, true);

    // ── Positionen ───────────────────────────────────────────────────────────
    let y = Math.max(ry, by) + 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...GRAY);
    doc.text('POS', MARGIN_L, y);
    doc.text('BEZEICHNUNG', X_DESC, y);
    doc.text('MENGE', X_QTY, y, { align: 'right' });
    doc.text('EINZEL NETTO', X_UNIT, y, { align: 'right' });
    doc.text('SUMME NETTO', X_SUM, y, { align: 'right' });
    y += 2.5;
    doc.setDrawColor(...BLUE);
    doc.setLineWidth(0.4);
    doc.line(MARGIN_L, y, MARGIN_R, y);
    y += 5.5;

    if (lines.length === 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...GRAY);
        doc.text('Keine Positionen erfasst.', MARGIN_L, y);
        y += 6;
    }

    lines.forEach((line, idx) => {
        const descLines = doc.splitTextToSize(String(line?.description || 'Belegzeile'), X_QTY - 6 - X_DESC);
        const metaBits = [
            line?.group || null,
            line?.supplier_article_no ? `Art.-Nr. ${line.supplier_article_no}` : null,
            line?.is_deposit ? 'Pfand' : null,
            line?.is_non_goods ? 'nicht Ware' : null,
        ].filter(Boolean).join(' · ');

        const rowH = 5.4 + (descLines.length - 1) * 4 + (metaBits ? 4 : 0);
        if (y + rowH > 250) {
            doc.addPage();
            y = 24;
        }

        if (idx % 2 === 1) {
            doc.setFillColor(249, 249, 250);
            doc.rect(MARGIN_L, y - 4.3, MARGIN_R - MARGIN_L, rowH, 'F');
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...GRAY);
        doc.text(String(idx + 1), MARGIN_L, y);
        doc.setTextColor(...INK);
        doc.text(descLines, X_DESC, y, { lineHeightFactor: 1.15 });
        doc.text(qtyLabel(line), X_QTY, y, { align: 'right' });
        doc.text(eur(line?.unit_price_net), X_UNIT, y, { align: 'right' });
        doc.text(eur(lineNet(line)), X_SUM, y, { align: 'right' });

        if (metaBits) {
            doc.setFontSize(7.5);
            doc.setTextColor(...GRAY);
            const metaLine = doc.splitTextToSize(metaBits, X_QTY - 6 - X_DESC)[0];
            doc.text(metaLine, X_DESC, y + (descLines.length - 1) * 4 + 3.4);
        }

        y += rowH;
        doc.setDrawColor(...GRAY_LIGHT);
        doc.setLineWidth(0.2);
        doc.line(MARGIN_L, y - 3.2, MARGIN_R, y - 3.2);
    });

    // ── Summen ───────────────────────────────────────────────────────────────
    y += 4;
    const sumRow = (label, value, bold = false) => {
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.setFontSize(bold ? 11 : 9);
        doc.setTextColor(...(bold ? INK : GRAY));
        doc.text(label, 155, y, { align: 'right' });
        doc.text(`${eur(value)} EUR`, MARGIN_R, y, { align: 'right' });
        y += bold ? 6 : 4.8;
    };
    if (lines.length > 0) {
        if (totals.goods > 0) sumRow('Waren netto', totals.goods);
        if (totals.deposit > 0) sumRow('Pfand netto', totals.deposit);
        if (totals.goods > 0 || totals.deposit > 0) sumRow('Positionen netto', totals.positions);
        doc.setDrawColor(...BLUE);
        doc.setLineWidth(0.4);
        doc.line(140, y - 1.5, MARGIN_R, y - 1.5);
        y += 4;
    }
    sumRow('Netto', totals.net);
    sumRow(`MwSt ${receipt?.tax_rate ?? 19}%`, totals.tax);
    sumRow('Brutto', totals.gross, true);

    // ── Notiz ────────────────────────────────────────────────────────────────
    const note = String(meta.text || '').trim();
    if (note) {
        y += 3;
        const noteLines = doc.splitTextToSize(note, MARGIN_R - MARGIN_L - 4);
        const noteH = 7 + noteLines.slice(0, 6).length * 4.5;
        doc.setFillColor(...GRAY_LIGHT);
        doc.roundedRect(MARGIN_L, y, MARGIN_R - MARGIN_L, noteH, 1.5, 1.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...GRAY);
        doc.text('NOTIZ', MARGIN_L + 2, y + 4.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...INK);
        noteLines.slice(0, 6).forEach((l, i) => doc.text(l, MARGIN_L + 2, y + 9 + i * 4.5));
        y += noteH + 4;
    }

    // ── Fußzeile ─────────────────────────────────────────────────────────────
    const footerY = Math.max(y + 8, 262);
    doc.setDrawColor(...GRAY_LIGHT);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_L, footerY - 5, MARGIN_R, footerY - 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...GRAY);
    const created = receipt?.created_date ? format(new Date(receipt.created_date), 'dd.MM.yyyy HH:mm') : null;
    doc.text(
        [`Beleg erfasst${created ? ` am ${created}` : ''}`, receipt?.ai_extracted ? 'per KI ausgelesen' : null]
            .filter(Boolean).join(' · '),
        MARGIN_L, footerY
    );
    const footer = [
        company?.tax_id ? `Steuernummer: ${company.tax_id}` : null,
        company?.tax_office ? `Finanzamt: ${company.tax_office}` : null,
        company?.vat_id ? `USt-IdNr.: ${company.vat_id}` : null,
    ].filter(Boolean);
    footer.forEach((l, i) => doc.text(l, MARGIN_L, footerY + 4.6 + i * 4.3));

    doc.setTextColor(...INK);
    const name = `Beleg_${receipt?.receipt_number || receipt?.receipt_date || 'unbenannt'}`.replace(/[^\w.\-]+/g, '_');
    doc.save(`${name}.pdf`);
}