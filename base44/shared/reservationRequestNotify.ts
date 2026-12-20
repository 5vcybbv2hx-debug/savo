/**
 * reservationRequestNotify.ts — Push-Regeln für Tischreservierungs-Anfragen
 * aus der Gästeseite.
 *
 * Feste Empfänger: Pierre Hugendubel und Marco Monachino (Employee-IDs).
 * Nie an Rollen, nie "an alle". Je Empfänger entsteht genau ein
 * Notification-Eintrag (recipient_id, category "reservierung") — der Push
 * geht über den bestehenden Kanal in pushPermissions (Deep-Link auf die
 * Anfragenliste).
 *
 * Wird von `incomingRequest` (Gästeseite) und `notifyReservationRequest`
 * (Entity-Trigger) genutzt, damit es nur eine Quelle für Text und Empfänger gibt.
 */

import { pushPeople, formatDE } from './pushPermissions.ts';

export const REQUEST_ROUTE = '/ReservationRequests';

export const REQUEST_RECIPIENTS = [
    '6956ee399bcc60ae02132395', // Pierre Hugendubel
    '695534ed911b0cd26dbbdbdd', // Marco Monachino
];

/** Ein Tagesfenster reicht: dieselbe Anfrage erzeugt nie zwei Pushes. */
const SAME_REQUEST_DEDUPE_MS = 24 * 60 * 60 * 1000;

function peopleLabel(count: number) {
    return `${count} ${count === 1 ? 'Person' : 'Personen'}`;
}

/** Kurzzeile für eine Anfrage: Datum, Uhrzeit, Personen, Bereich, Telefon. */
export function requestSummary(request: any) {
    const people = Number(request?.party_size) || 0;
    const parts = [`${formatDE(request?.reservation_date)} ${request?.reservation_time || ''}`.trim()];
    if (people > 0) parts.push(peopleLabel(people));
    if (request?.seating) parts.push(request.seating);
    if (request?.phone) parts.push(`Tel. ${request.phone}`);
    return parts.join(' · ');
}

/** Push an Pierre und Marco: neue Anfrage liegt in der Liste. */
export async function pushNewReservationRequest(base44: any, request: any) {
    if (!request?.name) return { sent: 0, skipped: 'no_data' };
    return pushPeople(base44, REQUEST_RECIPIENTS, {
        title: `Neue Reservierungsanfrage: ${request.name}`,
        message: requestSummary(request),
        route: REQUEST_ROUTE,
        type: 'general',
        category: 'reservierung',
        priority: 'wichtig',
        relatedId: request.id || '',
        dedupeMs: SAME_REQUEST_DEDUPE_MS,
    });
}

/** Push an Pierre und Marco: Anfrage wurde bestätigt oder abgelehnt. */
export async function pushReservationDecision(
    base44: any,
    request: any,
    outcome: 'confirm' | 'reject',
) {
    if (!request?.name) return { sent: 0, skipped: 'no_data' };
    const verb = outcome === 'confirm' ? 'bestätigt' : 'abgelehnt';
    return pushPeople(base44, REQUEST_RECIPIENTS, {
        title: `Reservierung ${verb}: ${request.name}`,
        message: `${requestSummary(request)} · ${outcome === 'confirm' ? 'Reservierung angelegt' : 'keine Reservierung angelegt'}`,
        route: REQUEST_ROUTE,
        type: 'general',
        category: 'reservierung',
        priority: 'info',
        relatedId: request.id || '',
        dedupeMs: SAME_REQUEST_DEDUPE_MS,
    });
}