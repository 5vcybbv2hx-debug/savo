/**
 * onWusaOrderCreated — Push bei einer neuen Wurstsalat-Bestellung.
 *
 * Empfänger: Pierre. Ist Pierre heute im Urlaub (genehmigt), geht die Meldung
 * an Marco. Ist auch Marco im Urlaub, wieder an Pierre. Immer nur eine Person.
 *
 * Versand und In-App-Meldung laufen über den zentralen Helfer `pushPeople`
 * (setzt url + data.route für den Router-Sprung, legt die Notification an).
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { parseEntityPayload, pushPeople, berlinToday } from '../../shared/pushPermissions.ts';

const PIERRE = '6956ee399bcc60ae02132395';
const MARCO = '695534ed911b0cd26dbbdbdd';
const ROUTE = '/Wusa';
const TITLE = 'Neue Wusa-Bestellung';

function isTestOrder(order: any) {
    return [order?.customer_name, order?.salad_name, order?.created_by_name]
        .some((v) => /test/i.test(String(v || '')));
}

async function isOnVacation(base44: any, employeeId: string) {
    const today = berlinToday();
    const list = await base44.asServiceRole.entities.VacationRequest.filter({
        employee_id: employeeId,
        type: 'Urlaub',
        status: 'genehmigt',
    });
    return (list || []).some((v: any) => {
        const start = String(v.start_date || '').slice(0, 10);
        const end = String(v.end_date || '').slice(0, 10);
        return start && end && start <= today && today <= end;
    });
}

async function pickRecipient(base44: any) {
    if (!(await isOnVacation(base44, PIERRE))) return PIERRE;
    if (!(await isOnVacation(base44, MARCO))) return MARCO;
    return PIERRE;
}

function buildMessage(order: any) {
    const quantity = Number(order?.quantity || 1);
    const parts = [
        order?.customer_name || order?.salad_name || 'Bestellung',
        `${quantity} Portion${quantity === 1 ? '' : 'en'}`,
        order?.pickup_time || '',
        order?.notes || order?.ingredients || '',
    ];
    return parts.map((p) => String(p).trim()).filter(Boolean).join(', ');
}

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const { eventType, data } = parseEntityPayload(await req.json());
        if (eventType && eventType !== 'create') return Response.json({ skipped: 'not_create' });
        if (!data) return Response.json({ skipped: 'no_data' });
        if (isTestOrder(data)) return Response.json({ skipped: 'test_order' });

        const recipientId = await pickRecipient(base44);

        const result = await pushPeople(base44, [recipientId], {
            title: TITLE,
            message: buildMessage(data),
            route: ROUTE,
            type: 'task',
            category: 'aufgabe',
            priority: 'wichtig',
            relatedId: data.id || '',
        });

        return Response.json({ ok: true, recipient_id: recipientId, ...result });
    } catch (error: any) {
        console.warn('[onWusaOrderCreated] Fehler:', error?.message || error);
        return Response.json({ ok: false, error: error?.message || String(error) });
    }
});