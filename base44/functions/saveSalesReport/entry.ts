import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Verkaufsbericht speichern (report_type "Artikelverkäufe").
// Läuft mit Service-Role, weil SalesReport nur für Admins angelegt werden darf
// und ein bestätigtes Überschreiben einen bestehenden Bericht löschen muss.
// Der Aufrufer muss Manager/Admin sein.
const MAX_ITEMS = 5000;

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const text = (value, max) => String(value ?? '').trim().slice(0, max);

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Nicht angemeldet' }, { status: 401 });

    const isManager = user.role === 'admin' || user.data?.is_manager === true;
    if (!isManager) {
      return Response.json({ error: 'Nur Manager und Admins dürfen Verkaufsberichte speichern' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { report_date, file_url, items, format, source_name, replace_report_ids } = body;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(report_date || ''))) {
      return Response.json({ error: 'report_date (YYYY-MM-DD) fehlt' }, { status: 400 });
    }
    if (!file_url) return Response.json({ error: 'file_url fehlt' }, { status: 400 });
    if (!Array.isArray(items) || items.length === 0) {
      return Response.json({ error: 'Keine Artikelzeilen übergeben' }, { status: 400 });
    }
    if (items.length > MAX_ITEMS) {
      return Response.json({ error: `Zu viele Positionen (max. ${MAX_ITEMS})` }, { status: 400 });
    }

    const cleanItems = items.map((it) => ({
      article_number: text(it?.article_number, 60),
      name: text(it?.name, 200),
      quantity: Number(it?.quantity) || 0,
      unit: text(it?.unit, 20),
      revenue: round2(it?.revenue),
      ...(Number(it?.vat_rate) > 0 ? { vat_rate: Number(it.vat_rate) } : {}),
      ...(Number(it?.vat_amount) > 0 ? { vat_amount: round2(it.vat_amount) } : {}),
    })).filter((it) => it.name && (it.quantity || it.revenue));

    if (cleanItems.length === 0) {
      return Response.json({ error: 'Keine gültigen Artikelzeilen übergeben' }, { status: 400 });
    }

    const totalRevenue = round2(cleanItems.reduce((sum, it) => sum + it.revenue, 0));
    const totalQuantity = round2(cleanItems.reduce((sum, it) => sum + it.quantity, 0));

    // Bestätigtes Überschreiben: alten Bericht samt Zeilen entfernen.
    const replaced = [];
    for (const id of Array.isArray(replace_report_ids) ? replace_report_ids.slice(0, 50) : []) {
      if (!id) continue;
      await base44.asServiceRole.entities.SalesDataItem.deleteMany({ report_id: id });
      await base44.asServiceRole.entities.SalesReport
        .delete(id)
        .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
      replaced.push(id);
    }

    const record = await base44.asServiceRole.entities.SalesReport.create({
      report_type: 'Artikelverkäufe',
      report_date,
      file_url,
      extracted_data: {
        format: text(format, 30) || 'unbekannt',
        source_name: text(source_name, 200),
        imported_at: new Date().toISOString(),
        items: cleanItems,
      },
      total_revenue: totalRevenue,
      total_transactions: totalQuantity,
      processing_status: 'completed',
      notes: `Import ${text(source_name, 200)}`.trim(),
    });

    return Response.json({
      ok: true,
      report_id: record.id,
      positions: cleanItems.length,
      total_revenue: totalRevenue,
      replaced,
    });
  } catch (error) {
    if (error.status === 429) {
      const { headers } = error.originalError?.response ?? error.response ?? error;
      return Response.json(
        { error: error.message },
        { status: 429, headers: { 'Retry-After': headers?.get?.('retry-after') ?? '60' } },
      );
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
}