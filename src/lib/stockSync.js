/**
 * Stock Transfer Utility — Keller → Theke Umbuchung
 * 
 * Wird aufgerufen wenn Keller-Person Artikel abhakt (Keller-Tab oder flache Auffüllliste).
 * Überträgt die physische Menge vom Keller-Fach ins Theken-Fach.
 * 
 * Zusätzlich: current_stock Reduzierung für Items die noch nicht über den Rundgang
 * erfasst wurden (stock_reduced=false).
 */
import { base44 } from '@/api/base44Client';

/** Hinweis am Auffüllposten, wenn die Menge nicht komplett ins Fach passte. */
export const FULL_SLOT_NOTE = 'Fach voll, Rest bleibt im Keller';

/**
 * Findet Theke- und Keller-StorageAssignments für einen Artikel.
 */
async function findAssignments(articleId, thekeAssignmentId) {
    const [allAssignments, allSlots, allAreas] = await Promise.all([
        base44.entities.StorageAssignment.filter({ is_active: true }, null, 1000),
        base44.entities.StorageSlot.list(null, 1000),
        base44.entities.Area.list(null, 100),
    ]);

    // Theke: entweder bekannt via assignmentId, oder per area_type !== 'lager'
    const thekeAssignment = thekeAssignmentId
        ? allAssignments.find(a => a.id === thekeAssignmentId)
        : allAssignments.find(a => {
            if (a.article_id !== articleId) return false;
            const slot = allSlots.find(s => s.id === a.storage_slot_id);
            const area = allAreas.find(ar => ar.id === slot?.area_id);
            return area?.area_type !== 'lager';
        });

    // Keller: area_type === 'lager', gleicher Artikel, anderes Assignment
    const kellerAssignment = allAssignments.find(a => {
        if (a.article_id !== articleId) return false;
        if (thekeAssignment && a.id === thekeAssignment.id) return false;
        const slot = allSlots.find(s => s.id === a.storage_slot_id);
        const area = allAreas.find(ar => ar.id === slot?.area_id);
        return area?.area_type === 'lager';
    });

    return { thekeAssignment, kellerAssignment };
}

/**
 * Transferiert Menge vom Keller ins Theken-Fach.
 *
 * Der Keller wird ausschließlich um die tatsächlich übertragene Menge reduziert.
 * Was nicht mehr ins Fach passt (Deckel = min_stock des Fachs), bleibt im Keller —
 * es darf nicht verschwinden.
 *
 * @param {string} articleId - Article ID
 * @param {number} transferQty - Gewünschte Menge
 * @param {string|null} thekeAssignmentId - Bekannte Theke-Assignment-ID (optional)
 * @param {boolean} revert - Wenn true: revertiert die Umbuchung (Theke-=, Keller+=)
 * @returns {Promise<{transferredQty: number, capped: boolean}>} tatsächlich umgebuchte Menge
 */
export async function transferKellerToTheke({ articleId, transferQty, thekeAssignmentId, revert = false }) {
    if (!articleId || !transferQty || transferQty <= 0) return { transferredQty: 0, capped: false };

    const { thekeAssignment, kellerAssignment } = await findAssignments(articleId, thekeAssignmentId);

    // Kein Theken-Fach vorhanden: reine Keller-Entnahme wie bisher.
    if (!thekeAssignment) {
        if (kellerAssignment && !revert) {
            const newKellerQty = Math.max(0, (parseFloat(kellerAssignment.quantity) || 0) - transferQty);
            await base44.entities.StorageAssignment.update(kellerAssignment.id, { quantity: newKellerQty });
        }
        return { transferredQty: transferQty, capped: false };
    }

    const thekeQty = parseFloat(thekeAssignment.quantity) || 0;
    // Übertragen wird nur, was das Fach noch aufnimmt (Deckel = min_stock).
    // Beim Revert gilt der Spiegel: höchstens das, was im Fach liegt —
    // so bleiben Fach und Keller immer in Summe gleich.
    const movedQty = revert
        ? Math.min(transferQty, Math.max(0, thekeQty))
        : thekeAssignment.min_stock != null
            ? Math.min(transferQty, Math.max(0, (parseFloat(thekeAssignment.min_stock) || 0) - thekeQty))
            : transferQty;

    const capped = movedQty < transferQty;
    if (movedQty <= 0) return { transferredQty: 0, capped };

    const updates = [
        base44.entities.StorageAssignment.update(thekeAssignment.id, {
            quantity: Math.max(0, revert ? thekeQty - movedQty : thekeQty + movedQty),
        }),
    ];

    if (kellerAssignment) {
        const kellerQty = parseFloat(kellerAssignment.quantity) || 0;
        const newKellerQty = Math.max(0, revert ? kellerQty + movedQty : kellerQty - movedQty);
        updates.push(
            base44.entities.StorageAssignment.update(kellerAssignment.id, { quantity: newKellerQty })
        );
    }

    await Promise.all(updates);

    return { transferredQty: movedQty, capped };
}

/**
 * Bedarf eines Auffüllpostens (needed_quantity, sonst quantity).
 */
export function restockItemQty(item) {
    if (!item) return 0;
    return item.needed_quantity != null
        ? (parseFloat(item.needed_quantity) || 0)
        : (parseFloat(item.quantity) || 0);
}

/**
 * Gruppiert Auffüllposten nach Theken-Fach (assignment_id).
 * Posten ohne assignment_id landen in einer Gruppe mit assignmentId = null —
 * für sie gilt weiter die bisherige Automatik (erstes passendes Theken-Fach).
 */
export function groupItemsByAssignment(items = []) {
    const groups = new Map();
    items.forEach(item => {
        const key = item.assignment_id || '__auto__';
        if (!groups.has(key)) {
            groups.set(key, { assignmentId: item.assignment_id || null, items: [] });
        }
        groups.get(key).items.push(item);
    });
    return [...groups.values()];
}

/**
 * Verteilt die geholte Menge auf die Fächer-Gruppen — jede Gruppe höchstens
 * in Höhe ihres eigenen Bedarfs. Bei voller Menge bekommt jede Gruppe exakt
 * ihren Bedarf, sonst proportional (Rundungsrest an die größte Gruppe).
 */
function allocateQty(groups, actualQty) {
    const needs = groups.map(g => g.items.reduce((sum, item) => sum + restockItemQty(item), 0));
    const totalNeeded = needs.reduce((sum, n) => sum + n, 0);

    if (!(actualQty > 0) || totalNeeded <= 0) return groups.map(() => 0);
    if (actualQty >= totalNeeded) return needs;

    const allocation = needs.map(need => Math.floor((actualQty * need) / totalNeeded));
    const rest = actualQty - allocation.reduce((sum, qty) => sum + qty, 0);
    const biggest = needs.indexOf(Math.max(...needs));
    if (biggest >= 0) allocation[biggest] += rest;
    return allocation;
}

/**
 * Bucht eine abgehakte Auffüllmenge je Theken-Fach (assignment_id) um.
 *
 * Ein Artikel kann in mehreren Thekenfächern liegen (z. B. Nichtraucher-Kühltheke
 * und Raucher-Bar). Jedes Fach bekommt nur seine eigene Menge — vorher ging die
 * komplette Menge an das erste Fach, während der Keller um alles reduziert wurde.
 *
 * Invariante (kein Datenverlust):
 *   Summe der Zuwächse in den Fächern + im Keller verbleibende Restmenge
 *   = abgehakte Menge.
 * Der Keller wird je Gruppe nur um die tatsächlich übertragene Menge reduziert;
 * shortfall ist die Menge, die nicht mehr ins Fach passte und im Keller bleibt.
 *
 * @returns {Promise<Array<{assignmentId: string|null, items: object[], requested: number, transferred: number, shortfall: number}>>}
 */
export async function transferRestockItemsToTheke({ articleId, items = [], actualQty }) {
    if (!articleId) return [];

    const groups = groupItemsByAssignment(items);
    const allocation = allocateQty(groups, actualQty);
    const results = [];

    for (let i = 0; i < groups.length; i++) {
        const group = groups[i];
        const requested = allocation[i];
        if (!(requested > 0)) continue;

        const { transferredQty } = await transferKellerToTheke({
            articleId,
            transferQty: requested,
            thekeAssignmentId: group.assignmentId,
        });

        results.push({
            assignmentId: group.assignmentId,
            items: group.items,
            requested,
            transferred: transferredQty,
            shortfall: Math.max(0, requested - transferredQty),
        });
    }

    return results;
}

/**
 * Reduziert Article.current_stock um den Verbrauch.
 * Nur aufrufen wenn stock_reduced=false (noch nicht über Rundgang erfasst).
 * 
 * @param {string} articleId
 * @param {number} consumedQty - Verbrauchte Menge
 */
export async function reduceCurrentStock(articleId, consumedQty) {
    if (!articleId || !consumedQty || consumedQty <= 0) return;
    try {
        const article = await base44.entities.Article.get(articleId);
        if (article?.current_stock != null) {
            const newStock = Math.max(0, (parseFloat(article.current_stock) || 0) - consumedQty);
            await base44.entities.Article.update(articleId, { current_stock: newStock });
        }
    } catch (e) { console.warn('[stockSync] current_stock Reduzierung fehlgeschlagen:', e); }
}

/**
 * Stellt Article.current_stock wieder her (beim Un-Complete).
 * 
 * @param {string} articleId
 * @param {number} restoreQty - Wiederherzustellende Menge
 */
export async function restoreCurrentStock(articleId, restoreQty) {
    if (!articleId || !restoreQty || restoreQty <= 0) return;
    try {
        const article = await base44.entities.Article.get(articleId);
        if (article?.current_stock != null) {
            const newStock = (parseFloat(article.current_stock) || 0) + restoreQty;
            await base44.entities.Article.update(articleId, { current_stock: newStock });
        }
    } catch (e) { console.warn('[stockSync] current_stock Restore fehlgeschlagen:', e); }
}