/**
 * deliveryNotePlausibility.js — Plausibilitätsgrenze für Lieferschein-Positionen.
 * Liegt die erkannte Menge über dem 20-fachen der üblichen Liefermenge des
 * Artikels, wird die Position gelb markiert und muss vor dem Buchen bestätigt werden.
 */

export const PLAUSIBILITY_FACTOR = 20;

/**
 * Übliche Liefermenge je Artikel aus der Lieferschein-Historie (Median der
 * tatsächlich gebuchten Mengen). Ohne Historie gilt die Gebindegröße.
 */
export function buildUsualQuantities(notes = []) {
  const collected = {};
  notes.forEach((note) => {
    (note.positions || []).forEach((p) => {
      if (!p.article_id || p.booked === false) return;
      const qty = Number(p.quantity_units ?? p.quantity_packages ?? p.quantity);
      if (!Number.isFinite(qty) || qty <= 0) return;
      collected[p.article_id] = collected[p.article_id] || [];
      collected[p.article_id].push(qty);
    });
  });
  const usual = {};
  Object.entries(collected).forEach(([articleId, list]) => {
    const sorted = [...list].sort((a, b) => a - b);
    usual[articleId] = sorted[Math.floor(sorted.length / 2)];
  });
  return usual;
}

/** Prüfergebnis für eine Position: { flagged, limit, usual, quantity }. */
export function plausibilityCheck(position, usualByArticle = {}, articles = []) {
  const quantity = Number(position?.quantity_packages ?? position?.quantity);
  if (!Number.isFinite(quantity)) return { flagged: false, limit: null, usual: null, quantity: null };

  const article = articles.find((a) => a.id === position?.article_id);
  const candidates = [
    usualByArticle[position?.article_id],
    Number(article?.quantity),
    Number(position?.units_per_packaging),
  ];
  const reference = candidates.find((v) => Number.isFinite(v) && v > 0) || 1;
  const limit = reference * PLAUSIBILITY_FACTOR;

  return { flagged: quantity > limit, limit, usual: reference, quantity };
}