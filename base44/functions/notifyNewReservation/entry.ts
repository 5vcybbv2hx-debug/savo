/**
 * notifyNewReservation — Meldung bei einer neuen Reservierung.
 *
 * Empfänger sind fest zwei Personen: Pierre und Marco — kein Push an das Team.
 * Keine Urlaubslogik (anders als bei Wusa-Bestellungen).
 * Notification + Push laufen über `pushPeople` (setzt url und data.route auf
 * die Reservierungsliste, damit der Klick per Router ohne Reload öffnet;
 * je Empfänger entsteht ein eigener Notification-Eintrag).
 * Nur bei Neuanlage — Änderungen lösen keinen zweiten Push aus.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { parseEntityPayload, pushPeople } from '../../shared/pushPermissions.ts';

const ROUTE = '/GuestHub';
const RECIPIENTS = [
    '6956ee399bcc60ae02132395', // Pierre Hugendubel
    '695534ed911b0cd26dbbdbdd', // Marco Monachino
];

function formatDate(dateStr: string) {
    if (!dateStr) return '';
    const parts = String(dateStr).split('-');
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

async function creatorName(base44: any, reservation: any) {
    if (reservation.created_by_name) return reservation.created_by_name;
    if (!reservation.created_by_id) return 'Unbekannt';
    try {
        const users = await base44.asServiceRole.entities.User.list();
        const user = (users || []).find((u: any) => u.id === reservation.created_by_id);
        const email = String(user?.email || '').toLowerCase();
        if (email) {
            const employees = await base44.asServiceRole.entities.Employee.filter({ email });
            const emp = (employees || [])[0];
            if (emp) return emp.short_name || emp.name || 'Unbekannt';
        }
        return user?.full_name || 'Unbekannt';
    } catch {
        return 'Unbekannt';
    }
}

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const { eventType, data } = parseEntityPayload(await req.json());
        if (eventType && eventType !== 'create') return Response.json({ skipped: 'not_create' });
        if (!data || !data.customer_name) {
            return Response.json({ ok: true, message: 'Keine Reservierungsdaten' });
        }

        const guests = Number(data.guests) || 0;
        const tables = Array.isArray(data.tables) && data.tables.length > 0
            ? data.tables.filter(Boolean).join(', ')
            : (data.table || '—');

        const title = `Neue Reservierung: ${data.customer_name}`;
        const message = `${formatDate(data.date)} ${data.time || ''}, ${guests} ${guests === 1 ? 'Person' : 'Personen'}, Tisch ${tables} – eingetragen von ${await creatorName(base44, data)}`;

        const result = await pushPeople(base44, RECIPIENTS, {
            title,
            message,
            route: ROUTE,
            type: 'general',
            category: 'reservierung',
            priority: 'wichtig',
            relatedId: data.id || '',
        });

        return Response.json({ ok: true, recipients: RECIPIENTS, ...result });
    } catch (error: any) {
        return Response.json({ error: error.message }, { status: 500 });
    }
});