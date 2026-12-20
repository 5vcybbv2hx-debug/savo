/**
 * notifyWusaRequest — Push bei jeder neuen WusaRequest.
 *
 * Läuft aus dem Workflow "Push - Neue Wusa-Anfrage" (Entity-Trigger auf create).
 * Empfänger: Pierre, im Urlaub Marco — kein Rollen-Push.
 * Doppelte Läufe (Gästeseite + Trigger) werden in pushPeople über Titel,
 * Bezug und ein Tagesfenster zusammengefasst.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { parseEntityPayload } from '../../shared/pushPermissions.ts';
import { pushNewWusaRequest } from '../../shared/wusaRequestNotify.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const body = await req.json().catch(() => ({}));
        const { eventType, data } = parseEntityPayload(body);
        if (eventType && eventType !== 'create') return Response.json({ skipped: 'not_create' });

        const id = data?.id || body?.entity_id || body?.request_id || '';
        let request = data;
        if ((!request || !request.name) && id) {
            request = await base44.asServiceRole.entities.WusaRequest.get(id).catch(() => null);
        }
        if (!request?.name) return Response.json({ ok: true, skipped: 'no_data' });

        const result = await pushNewWusaRequest(base44, request);
        return Response.json({ ok: true, ...result });
    } catch (error: any) {
        return Response.json({ error: error?.message || String(error) }, { status: 500 });
    }
});