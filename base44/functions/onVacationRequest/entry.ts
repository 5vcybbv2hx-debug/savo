/**
 * onVacationRequest — Push an die Manager, wenn ein neuer Urlaubsantrag eingeht.
 *
 * Aufruf: Workflow "Push: Neuer Urlaubsantrag → Manager" (Trigger: VacationRequest create).
 * Deep-Link: /MyArea?tab=urlaub
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { notifyManagers } from '../../shared/notifyManagers.ts';

const ROUTE = '/MyArea?tab=urlaub';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const body = await req.json().catch(() => ({}));
        const data = body?.args?.data || body?.data || body?.args || body || {};

        const employee = data?.employee_name || 'Ein Mitarbeiter';
        const from = data?.start_date || '';
        const to = data?.end_date || '';
        const period = from ? `${from}${to && to !== from ? ` – ${to}` : ''}` : '';
        const kind = data?.type ? ` (${data.type})` : '';

        await notifyManagers(base44, {
            type: 'task',
            category: 'schicht',
            priority: 'wichtig',
            title: '🏖️ Neuer Urlaubsantrag',
            message: `${employee}${kind}${period ? `: ${period}` : ''}`,
            route: ROUTE,
        });

        return Response.json({ success: true, route: ROUTE });
    } catch (error: any) {
        console.error('[onVacationRequest] Fehler:', error);
        return Response.json({ error: error?.message || String(error) }, { status: 500 });
    }
});