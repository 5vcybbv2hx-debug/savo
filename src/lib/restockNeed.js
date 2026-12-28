/**
 * Bedarf eines Auffüllpostens.
 *
 * needed_quantity ist der Bedarf. Ist er nicht gesetzt (Alt- oder Scan-Posten),
 * zählt die eingetragene quantity. needed_quantity === 0 bedeutet: kein Bedarf.
 */
export function restockNeed(item) {
    if (!item) return 0;
    if (item.needed_quantity != null) return parseFloat(item.needed_quantity) || 0;
    return parseFloat(item.quantity) || 0;
}

/** Offener Posten mit echtem Bedarf — nur diese zählen als „offener Artikel“. */
export function hasRestockNeed(item) {
    return !item?.is_completed && restockNeed(item) > 0;
}

/**
 * Artikel-Gruppen für die Kellerliste.
 * Badge und Liste werden aus derselben Menge gebildet, damit die Zahlen nicht
 * auseinanderlaufen. Altposten mit Bedarf 0 gelten als erledigt (nichts zu holen)
 * und werden nirgends mitgezählt.
 */
export function openRestockGroups(items = []) {
    const groups = {};
    items.filter(hasRestockNeed).forEach(item => {
        const key = item.article_id || 'unknown';
        if (!groups[key]) {
            groups[key] = {
                article_id: key,
                article_name: item.article_name || 'Unbekannter Artikel',
                total_needed: 0,
                items: [],
            };
        }
        groups[key].total_needed += restockNeed(item);
        groups[key].items.push(item);
    });
    return Object.values(groups).sort((a, b) => a.article_name.localeCompare(b.article_name));
}

/** Anzahl offener Artikel — gleiche Menge wie die Kellerliste. */
export function countOpenRestockArticles(items = []) {
    return openRestockGroups(items).length;
}