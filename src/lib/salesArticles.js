/**
 * salesArticles.js — Artikelmengen und Deckungsbeitrag der Verkaufs-Analyse.
 *
 * Datenquellen (bewusst getrennt von den Bon-Summen des Bestellberichts):
 *  · SalesReport mit report_type "Artikelverkäufe" → extracted_data.items
 *    (oder .positions; extracted_data darf auch als JSON-String vorliegen)
 *  · SalesDataItem (Verkaufsübersichten je Bericht)
 * Beide beschreiben denselben Bericht — je Bericht gilt genau eine Quelle
 * (die gespeicherten Zeilen, sonst die Auslesung), damit nichts doppelt zählt.
 *
 * Abgleich mit dem Artikelstamm über Artikelnummer (Barcode + Lieferanten-
 * nummern) und Name. Ohne Treffer bleibt der Deckungsbeitrag leer statt 0.
 *
 * Kosten je Portion in fester Reihenfolge: Rezeptkosten (recipeCosting.js,
 * Quelle der Wahrheit) → gepflegter Karten-Einkaufspreis → Artikel-Einkaufspreis
 * je Portion → keine Kosten. Flaschenpreise gelten nie als Portionspreis.
 */
import { pad2 } from '@/lib/monthlyAnalysis';
import { calcIngredientCost, calcRecipeCost } from '@/lib/recipeCosting';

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
    // `list` für die Rezeptkosten (calcRecipeCost sucht Zutaten per article_id)
    return { byNumber, byName, list: articles || [] };
}

// ── Karte (MenuItem) ────────────────────────────────────────────────────────

/** "Vodka Soda NR" → "vodka soda" (Bereichs-Kennung am Ende ignorieren) */
const bareNameKey = (name) =>
    nameKey(String(name || '').trim().replace(/\s+[A-Z]{2,3}$/, ''));

/**
 * Karte als Nachschlagewerk: Name, Rezept und verknüpfte Artikel.
 * Damit findet auch ein Mischgetränk seinen Menüpunkt, wenn der Bericht
 * nur den Rohstoff kennt.
 */
export function buildMenuIndex({ menuItems, recipes }) {
    const byName = new Map();
    const byArticleId = new Map();
    const byRecipeName = new Map();

    const menu = menuItems || [];
    const recipeList = recipes || [];
    const menuById = new Map(menu.map((m) => [m.id, m]));
    const recipesById = new Map(recipeList.map((r) => [r.id, r]));

    const linkRecipe = (recipe, item) => {
        if (!recipe || !item) return;
        const key = nameKey(recipe.name);
        if (key) byRecipeName.set(key, item);
        const ingredients = [
            ...(recipe.ingredients || []),
            ...(recipe.mix_variants || []).flatMap((v) => v.ingredients || []),
        ];
        for (const ing of ingredients) {
            if (ing.article_id) byArticleId.set(ing.article_id, item);
        }
    };

    for (const item of menu) {
        const key = nameKey(item.name);
        if (key) byName.set(key, item);
        for (const id of item.linked_article_ids || []) byArticleId.set(id, item);
        if (item.linked_recipe_id) linkRecipe(recipesById.get(item.linked_recipe_id), item);
    }

    // Gegenrichtung: Rezept verweist auf Menüpunkte
    for (const recipe of recipeList) {
        for (const id of recipe.linked_menu_item_ids || []) linkRecipe(recipe, menuById.get(id));
    }

    return { byName, byArticleId, byRecipeName, recipesById };
}

function resolveMenuItem(entry, menuIndex) {
    if (!menuIndex) return null;
    return menuIndex.byName.get(entry.key)
        || menuIndex.byName.get(bareNameKey(entry.name))
        || menuIndex.byRecipeName.get(entry.key)
        || (entry.article ? menuIndex.byArticleId.get(entry.article.id) : null)
        || null;
}

// ── Berichte lesen ───────────────────────────────────────────────────────────

const REPORT_TYPE_KEY = 'artikelverk';
const POSITION_KEYS = ['items', 'positions', 'rows', 'lines'];

/** "Artikelverkäufe" · "artikelverkäufe" · "Artikelverkaeufe" → gleich */
function typeKey(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/ä/g, 'ae')
        .replace(/ö/g, 'oe')
        .replace(/ü/g, 'ue')
        .replace(/ß/g, 'ss')
        .replace(/[^a-z0-9]/g, '');
}

export function isArticleReport(report) {
    return typeKey(report?.report_type).includes(REPORT_TYPE_KEY);
}

/** extracted_data liegt als Objekt oder als JSON-String vor — beides lesen. */
export function readExtracted(report) {
    const raw = report?.extracted_data;
    if (!raw) return {};
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            return {};
        }
    }
    return typeof raw === 'object' ? raw : {};
}

/** Zeitraum des Berichts: aus extracted_data.from/to, sonst report_date. */
export function reportPeriod(report) {
    const ed = readExtracted(report);
    const fallback = normalizeItemDate(report?.report_date);
    const a = normalizeItemDate(ed.from || ed.start || ed.date || fallback);
    const b = normalizeItemDate(ed.to || ed.end || ed.date || a || fallback);
    if (!a && !b) return null;
    const from = a || b;
    const to = b || a;
    return from <= to ? { from, to } : { from: to, to: from };
}

function positionRevenue(it) {
    const direct = it.revenue ?? it.umsatz ?? it.gross ?? it.brutto ?? it.amount;
    if (direct != null && direct !== '') return Number(direct) || 0;
    return (Number(it.net ?? it.netto) || 0) + (Number(it.vat ?? it.mwst) || 0);
}

/** Artikelzeilen eines Berichts (erster gefundener Positionsschlüssel). */
export function reportRows(report) {
    const ed = readExtracted(report);
    const list = POSITION_KEYS.map((k) => ed[k]).find((v) => Array.isArray(v) && v.length) || [];
    const headDate = normalizeItemDate(ed.date);
    return list.map((it) => ({
        name: it.name ?? it.item_name ?? it.bezeichnung ?? it.produkt ?? '',
        category: it.category ?? it.kategorie ?? it.group ?? '',
        quantity: Number(it.quantity ?? it.menge ?? it.quantity_sold ?? it.anzahl) || 0,
        revenue: positionRevenue(it),
        articleNumber: it.article_number || it.article_no || it.artikelnummer || it.artikel_nr || '',
        date: normalizeItemDate(it.date || it.datum || headDate),
    }));
}

const DAY_MS = 24 * 60 * 60 * 1000;
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;

function monthsBetween(from, to) {
    const out = [];
    if (!from || !to) return out;
    let y = Number(from.slice(0, 4));
    let m = Number(from.slice(5, 7));
    const endY = Number(to.slice(0, 4));
    const endM = Number(to.slice(5, 7));
    if (!y || !m || !endY || !endM) return out;
    while ((y < endY || (y === endY && m <= endM)) && out.length < 120) {
        out.push(`${y}-${pad2(m)}`);
        m += 1;
        if (m > 12) { m = 1; y += 1; }
    }
    return out;
}

/**
 * Berichte, die das Fenster überlappen — ohne Doppelzählung:
 * der Bericht mit dem größten Zeitraum gilt, kleinere nur für Tage,
 * die dort noch fehlen.
 */
export function selectArticleReports({ reports, from, to }) {
    const candidates = [];
    for (const rep of reports || []) {
        if (!isArticleReport(rep)) continue;
        const period = reportPeriod(rep);
        if (!period) continue;
        const start = period.from > from ? period.from : from;
        const end = period.to < to ? period.to : to;
        if (start > end) continue;
        candidates.push({
            report: rep,
            span: daysBetween(period.from, period.to),
            overlap: { start, end },
            overlapDays: daysBetween(start, end),
        });
    }

    candidates.sort((a, b) => b.span - a.span || b.overlapDays - a.overlapDays);

    const accepted = [];
    const covered = [];
    for (const c of candidates) {
        const already = covered.some((r) => r.start <= c.overlap.start && r.end >= c.overlap.end);
        if (already) continue;
        accepted.push(c.report);
        covered.push(c.overlap);
    }
    return accepted;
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

    for (const rep of selectArticleReports({ reports, from, to })) {
        usedReports.add(rep.id);
        const period = reportPeriod(rep);
        if (period) for (const m of monthsBetween(period.from, period.to)) reportMonths.add(m);

        const stored = storedByReport.get(rep.id);
        rows.push(...(stored?.length ? stored : reportRows(rep)));
    }

    // Verkaufsübersichten ohne (mehr vorhandenen) Bericht: nur echte Artikelzeilen,
    // Umsatzzeilen aus Z-Abschlägen haben keine Kategorie und bleiben draußen.
    const knownReports = new Set((reports || []).map((r) => r.id));
    for (const [reportId, list] of storedByReport) {
        if (usedReports.has(reportId) || knownReports.has(reportId)) continue;
        for (const row of list) {
            if (row.category) rows.push(row);
        }
    }

    return { rows, reportMonths };
}

// ── Kosten je Portion ──────────────────────────────────────────────────────

/** "2 cl" · "0,33 l" · "4cl" → { amount, unit }; null, wenn nicht lesbar. */
function parseSize(size) {
    const v = String(size || '').toLowerCase().replace(',', '.').trim();
    const m = v.match(/(\d+(?:\.\d+)?)\s*(ml|cl|kg|g|l)\b/);
    if (!m) return null;
    return { amount: parseFloat(m[1]), unit: m[2] };
}

/** Kategorien, die als Flasche eingekauft werden — nie als Portionspreis verwenden. */
const BOTTLE_CATEGORY = /spirituos|wein|lik(ö|oe)r/i;

/** Rezeptkosten je Portion — Rezeptkosten sind die Quelle der Wahrheit. */
function recipeUnitCost(menuItem, menuIndex, articles) {
    if (!menuItem?.linked_recipe_id) return null;
    const recipe = menuIndex?.recipesById?.get(menuItem.linked_recipe_id);
    if (!recipe?.ingredients?.length) return null;
    const hasVariants = (recipe.mix_variants || []).length > 0;
    const baseIngredients = hasVariants
        ? recipe.ingredients.filter((i) => i.is_base !== false)
        : recipe.ingredients;
    const variant = hasVariants && menuItem.linked_variant_name
        ? (recipe.mix_variants || []).find((v) => v.name === menuItem.linked_variant_name)
        : null;
    const cost = calcRecipeCost(baseIngredients, articles, {
        variantIngredients: variant?.ingredients || [],
    });
    return cost > 0 ? cost : null;
}

/**
 * Kosten je verkaufter Portion in fester Reihenfolge:
 * (a) Menüpunkt mit Rezept → Rezeptkosten, (b) gepflegter Karten-Einkaufspreis,
 * (c) Artikel-Einkaufspreis je Portion, (d) keine Kostenbasis.
 * Flaschenpreise gelten nie als Portionspreis: bei Spirituosen/Wein wird über
 * cl × Literpreis gerechnet (Größe am Menüpunkt), sonst bleibt die Zeile ohne Kosten.
 */
export function resolveUnitCost(entry, { articleIndex, menuIndex } = {}) {
    const articles = articleIndex?.list || [];

    const fromRecipe = recipeUnitCost(entry.menuItem, menuIndex, articles);
    if (fromRecipe != null) return { cost: fromRecipe, basis: 'recipe' };

    const menuPrice = parseFloat(entry.menuItem?.purchase_price);
    if (Number.isFinite(menuPrice) && menuPrice > 0) return { cost: menuPrice, basis: 'article' };

    const article = entry.article;
    const unitPrice = parseFloat(article?.purchase_price);
    if (!article || !Number.isFinite(unitPrice) || unitPrice <= 0) return { cost: null, basis: 'none' };

    // Spirituosen & Wein: nur je Portion (cl × Literpreis / 1000), nie den Flaschenpreis
    const size = parseSize(entry.menuItem?.size);
    if (size) {
        const portion = calcIngredientCost(article, size.amount, size.unit);
        if (portion > 0) return { cost: portion, basis: 'article' };
    }
    if (BOTTLE_CATEGORY.test(article.category || '')) return { cost: null, basis: 'none' };
    return { cost: unitPrice, basis: 'article' };
}

/**
 * Zeilen zu Artikeln verdichten, Anteil und Deckungsbeitrag rechnen.
 * Die Zuordnung (Karte / Artikel / fehlt) ändert nur die Kennzeichnung,
 * nicht die Mengen und Umsätze.
 */
export function aggregateArticles(rows, articleIndex, menuIndex = null) {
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
            menuItem: null,
            match: null,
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

    // Zuordnung in fester Reihenfolge: Karte (Name) → Karte (Rezept/Artikel) → Artikelstamm
    for (const entry of map.values()) {
        entry.menuItem = resolveMenuItem(entry, menuIndex);
        entry.match = entry.menuItem ? 'menu' : (entry.article ? 'article' : 'missing');
    }

    const totalRevenue = [...map.values()].reduce((s, e) => s + e.revenue, 0);

    const list = [...map.values()].map((e) => {
        const { cost, basis } = resolveUnitCost(e, { articleIndex, menuIndex });
        const hasCost = cost != null && cost > 0;
        const contribution = hasCost ? e.revenue - cost * e.quantity : null;
        return {
            ...e,
            share: totalRevenue ? (e.revenue / totalRevenue) * 100 : 0,
            unitCost: hasCost ? cost : null,
            costBasis: basis,
            hasCost,
            contribution,
            contributionPct: hasCost && e.revenue ? (contribution / e.revenue) * 100 : null,
        };
    }).sort((a, b) => b.revenue - a.revenue);

    const quantity = list.reduce((s, e) => s + e.quantity, 0);
    const withCostRows = list.filter((e) => e.hasCost);
    const withoutCostRows = list.filter((e) => !e.hasCost);
    const contribution = withCostRows.reduce((s, e) => s + e.contribution, 0);
    const revenueWithCost = withCostRows.reduce((s, e) => s + e.revenue, 0);
    const categories = [...new Set(list.map((e) => e.category))].sort((a, b) => a.localeCompare(b, 'de'));
    const menuCount = list.filter((e) => e.match === 'menu').length;
    const missingCount = list.filter((e) => e.match === 'missing').length;

    return {
        rows: list,
        quantity,
        revenue: totalRevenue,
        contribution,
        contributionPct: revenueWithCost ? (contribution / revenueWithCost) * 100 : null,
        revenueWithCost,
        withCost: withCostRows.length,
        withoutCost: withoutCostRows.length,
        withoutCostRevenue: withoutCostRows.reduce((s, e) => s + e.revenue, 0),
        recipeCount: list.filter((e) => e.costBasis === 'recipe').length,
        articleBasisCount: list.filter((e) => e.costBasis === 'article').length,
        categories,
        menuCount,
        missingCount,
        menuShare: list.length ? (menuCount / list.length) * 100 : 0,
    };
}

/** Monate mit Artikelmengen (für die Datenlage-Zeile). */
export function articleMonthsOf({ reports, dataItems }) {
    const months = new Set();
    for (const rep of reports || []) {
        if (!isArticleReport(rep)) continue;
        const period = reportPeriod(rep);
        if (!period) continue;
        for (const m of monthsBetween(period.from, period.to)) months.add(m);
    }
    for (const it of dataItems || []) {
        if (!it.category) continue;
        const d = normalizeItemDate(it.date);
        if (d) months.add(d.slice(0, 7));
    }
    return months;
}