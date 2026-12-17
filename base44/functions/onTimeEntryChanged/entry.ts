/**
 * onTimeEntryChanged — Meldung an den Mitarbeiter, wenn sein Zeiteintrag
 * zurück auf Entwurf/abgelehnt gesetzt oder in den Stunden geändert wird (#3).
 *
 * Eine Genehmigung löst bewusst keine Meldung aus.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { parseEntityPayload, formatDE, pushPeople } from '../../shared/pushPermissions.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const { eventType, data, oldData } = parseEntityPayload(await req.json());
        if (eventType !== 'update' || !data?.employee_id) {
            return Response.json({ skipped: 'not_relevant' });
        }

        const statusChanged = data.status !== oldData?.status
            && ['entwurf', 'abgelehnt'].includes(data.status);
        const hoursChanged = Number(data.total_hours || 0) !== Number(oldData?.total_hours || 0);

        if (!statusChanged && !hoursChanged) {
            return Response.json({ skipped: 'no_relevant_change' });
        }

        const result = await pushPeople(base44, [data.employee_id], {
            title: 'Zeit geändert',
            message: `Deine Zeit ${formatDE(data.date)} wurde geändert.`,
            route: '/TimeTracking',
            category: 'schicht',
            relatedId: data.id,
        });

        return Response.json({ ok: true, ...result });
    } catch (error: any) {
        console.warn('[onTimeEntryChanged] Fehler:', error?.message || error);
        return Response.json({ ok: false, error: error?.message || String(error) });
    }
});