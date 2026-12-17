/**
 * onIncidentStatus — Meldung an den Melder, wenn sein Vorfall nachbearbeitet
 * oder abgeschlossen wurde (#15). Hier ist der Melder ausdrücklich Empfänger.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { parseEntityPayload, pushPeople, employeeForUserId } from '../../shared/pushPermissions.ts';

const CLOSED_STATUSES = ['dokumentiert', 'abgeschlossen'];

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const { eventType, data, oldData } = parseEntityPayload(await req.json());
        if (eventType !== 'update') return Response.json({ skipped: 'not_relevant' });
        if (!CLOSED_STATUSES.includes(data?.status) || data.status === oldData?.status) {
            return Response.json({ skipped: 'no_status_change' });
        }

        const melder = await employeeForUserId(base44, data.created_by_id);
        if (!melder) return Response.json({ skipped: 'no_reporter' });

        const result = await pushPeople(base44, [melder.id], {
            title: 'Vorfall aktualisiert',
            message: `${data.type || 'Vorfall'}: ${data.status}`,
            route: '/Incidents',
            category: 'schicht',
            relatedId: data.id,
        });

        return Response.json({ ok: true, ...result });
    } catch (error: any) {
        console.warn('[onIncidentStatus] Fehler:', error?.message || error);
        return Response.json({ ok: false, error: error?.message || String(error) });
    }
});