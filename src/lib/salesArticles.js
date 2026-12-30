/**
 * salesArticles.js — Artikelmengen und Deckungsbeitrag der Verkaufs-Analyse.
 *
 * Datenquellen (bewusst getrennt von den Bon-Summen des Bestellberichts):
 *  · SalesReport mit report_type "Artikelverkäufe" → extracted_data.items
 *  · SalesDataItem (Verkaufsübersichten je Bericht)
 * Beide beschreiben denselben Bericht — je Bericht gilt genau eine Quelle
 * (die gespeicherten Zeilen, sonst die Auslesung), damit nichts doppelt zählt.
 *
 * Abgleich mit dem Artikelstamm über Artikelnummer (Barcode + Lieferanten-
 * nummern) und Name. Ohne Treffer bleibt der Deckungsbeitrag leer statt 0.
 */
import { pad2 } from '@/lib/monthlyAnalysis';

/** "2026-03-10" · "10.03.2026" · "2026-03-10T…" → "2026-03-10" */
export function normalizeItemDate(value) {
    const s = String(value || '').trim();
    const de = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (de) return `${de[3]}-${pad2(de[2])}-${pad2(de[1])}`;
    return s.slice(0, 10);
}

/** "Mojito Favoriten (Mojito Classic)" → "Mojito Classic" */
export function cleanName(name) {
    const n = String(name || '').trim();
    const fav = n.match(/^(.+?)\s+favoriten\s*\(([^)]+)\)$/i);
    return fav ? fav[2].trim() : n;
}

const nameKey = (name) =>
    cleanName(name).toLowerCase().replace(/\s+/g, ' ').replace(/[.,;:()]/g, '').trim();

export function buildArticleIndex(articles) {
    const byNumber = new Map();
    const byName = new Map();
    for (const a of articles || []) {
        if (a.barcode) byNumber.set(String(a.barcode).trim(), a);
        for (const no of Object.values(a.supplier_article_numbers || {})) {
            if (no) byNumber.set(String(no).trim(), a);
        }
        const key = nameKey(a.name);
        if (key) byName.set(key, a);
    }
    return { byNumber, byName };
}

/**
 * Zeilen des Zeitraums einsammeln — je Bericht nur eine Quelle.
 * @returns {{rows: Array, reportMonths: Set<string>}}
 */
export function collectArticleSales({ reports, dataItems, from, to }) {
    const storedByReport = new Map();
    for (const it of dataItems || []) {
        const d = normalizeItemDate(it.date);
        if (!d || d < from || d > to) continue;
        const list = storedByReport.get(it.report_id) || [];
        list.push({
            name: it.item_name,
            category: it.category,
            quantity: it.quantity_sold,
            revenue: it.revenue,
            articleNumber: it.article_number,
        });
        storedByReport.set(it.report_id, list);
    }

    const rows = [];
    const usedReports = new Set();
    const reportMonths = new Set();

    for (const rep of reports || []) {
        if (rep.report_type !== 'Artikelverkäufe') continue;
        const d = normalizeItemDate(rep.report_date);
        if (!d || d < from || d > to) continue;
        usedReports.add(rep.id);
        reportMonths.add(d.slice(0, 7));

        const stored = storedByReport.get(rep.id);
        const list = stored?.length
            ? stored
            : (rep.extracted_data?.items || []).map((it) => ({
                name: it.name,
                category: it.category,
                quantity: it.quantity,
                revenue: it.revenue,
                articleNumber: it.article_number || it.article_no,
            }));
        rows.push(...list);
    }

    // Verkaufsübersichten ohne (mehr vorhandenen) Bericht: nur echte Artikelzeilen,
    // Umsatzzeilen aus Z-Abschlägen haben keine Kategorie und bleiben draußen.
    for (const [reportId, list] of storedByReport) {
        if (usedReports.has(reportId)) continue;
        for (const row of list) {
            if (row.category) rows.push(row);
        }
    }

    return { rows, reportMonths };
}

/** Zeilen zu Artikeln verdichten, Anteil und Deckungsbeitrag rechnen. */
export function aggregateArticles(rows, articleIndex) {
    const map = new Map();

    for (const r of rows || []) {
        const key = nameKey(r.name) || '—';
        const entry = map.get(key) || {
            key,
            name: cleanName(r.name) || 'Ohne Namen',
            category: r.category || 'Ohne Kategorie',
            quantity: 0,
            revenue: 0,
            article: null,
        };
        entry.quantity += Number(r.quantity) || 0;
        entry.revenue += Number(r.revenue) || 0;
        if (!entry.category && r.category) entry.category = r.category;
        if (!entry.article) {
            const byNo = r.articleNumber
                ? articleIndex.byNumber.get(String(r.articleNumber).trim())
                : null;
            entry.article = byNo || articleIndex.byName.get(key) || null;
        }
        map.set(key, entry);
    }

    const totalRevenue = [...map.values()].reduce((s, e) => s + e.revenue, 0);

    const list = [...map.values()].map((e) => {
        const unitCost = Number(e.article?.purchase_price) || 0;
        const hasCost = !!e.article && unitCost > 0;
        return {
            ...e,
            share: totalRevenue ? (e.revenue / totalRevenue) * 100 : 0,
            unitCost,
            hasCost,
            contribution: hasCost ? e.revenue - unitCost * e.quantity : null,
        };
    }).sort((a, b) => b.revenue - a.revenue);

    const quantity = list.reduce((s, e) => s + e.quantity, 0);
    const contribution = list.reduce((s, e) => s + (e.contribution || 0), 0);
    const categories = [...new Set(list.map((e) => e.category))].sort((a, b) => a.localeCompare(b, 'de'));

    return {
        rows: list,
        quantity,
        revenue: totalRevenue,
        contribution,
        withCost: list.filter((e) => e.hasCost).length,
        categories,
    };
}

/** Monate mit Artikelmengen (für die Datenlage-Zeile). */
export function articleMonthsOf({ reports, dataItems }) {
    const months = new Set();
    for (const rep of reports || []) {
        if (rep.report_type !== 'Artikelverkäufe') continue;
        const d = normalizeItemDate(rep.report_date);
        if (d) months.add(d.slice(0, 7));
    }
    for (const it of dataItems || []) {
        if (!it.category) continue;
        const d = normalizeItemDate(it.date);
        if (d) months.add(d.slice(0, 7));
    }
    return months;
}