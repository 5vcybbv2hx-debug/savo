/**
 * wusaRequestNotify.ts — Push-Regel für Wusa-Bestellungen aus der Gästeseite.
 *
 * Empfänger ist genau eine Person: Pierre Hugendubel. Ist Pierre heute im
 * Urlaub (genehmigt), geht die Meldung an Marco Monachino. Nie an beide,
 * nie an Rollen. Der Push läuft über den bestehenden Kanal in pushPermissions
 * (setzt url + data.route) und legt je Empfänger genau einen
 * Notification-Eintrag an (recipient_id, category "aufgabe",
 * related_id = WusaRequest-ID).
 *
 * Genutzt von `incomingRequest` (Gästeseite) und `notifyWusaRequest`
 * (Entity-Trigger), damit es nur eine Quelle für Text und Empfänger gibt.
 */

import { pushPeople, formatDE } from './pushPermissions.ts';
import { pickDutyRecipient } from './dutyRecipient.ts';

export const WUSA_REQUEST_ROUTE = '/Wusa';

/** Ein Tagesfenster reicht: dieselbe Anfrage erzeugt nie zwei Pushes. */
const SAME_REQUEST_DEDUPE_MS = 24 * 60 * 60 * 1000;

/** Kurzzeile für eine Bestellung: Abholung, Menge, Telefon, Etikett, Wünsche. */
export function wusaRequestSummary(request: any) {
    const quantity = Number(request?.quantity) || 0;
    const parts = [`${formatDE(request?.pickup_date)} ${request?.pickup_time || ''}`.trim()];
    if (quantity > 0) parts.push(`${quantity} Portion${quantity === 1 ? '' : 'en'}`);
    if (request?.phone) parts.push(`Tel. ${request.phone}`);
    if (request?.label_text) parts.push(`Etikett: ${request.label_text}`);
    const removed = Array.isArray(request?.removed_ingredients)
        ? request.removed_ingredients.map((s: any) => String(s).trim()).filter(Boolean)
        : [];
    if (removed.length > 0) parts.push(`ohne ${removed.join(', ')}`);
    return parts.join(' · ');
}

/** Push an Pierre (im Urlaub: Marco): neue Bestellung liegt in der Übersicht. */
export async function pushNewWusaRequest(base44: any, request: any) {
    if (!request?.name) return { sent: 0, skipped: 'no_data' };
    const recipientId = await pickDutyRecipient(base44);
    return pushPeople(base44, [recipientId], {
        title: `Neue Wusa-Bestellung: ${request.name}`,
        message: wusaRequestSummary(request),
        route: WUSA_REQUEST_ROUTE,
        type: 'task',
        category: 'aufgabe',
        priority: 'wichtig',
        relatedId: request.id || '',
        dedupeMs: SAME_REQUEST_DEDUPE_MS,
    });
}