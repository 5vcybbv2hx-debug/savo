/**
 * onShiftSwapEvent — Schichttausch-Anfrage und Antwort (#5).
 *
 * Empfänger ist immer die andere Seite:
 *  - Anfrage → Tauschpartner (und die Manager zur Koordination)
 *  - Antwort → Antragsteller
 * Ein offenes Tauschmarkt-Angebot geht NIE an alle Mitarbeiter, sondern nur an
 * die Manager. Der Melder (Antragsteller) wird nie benachrichtigt.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { parseEntityPayload, formatDE, pushPeople, employeesWithPermission } from '../../shared/pushPermissions.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const { eventType, data, oldData } = parseEntityPayload(await req.json());
        if (!eventType || !data) return Response.json({ message: 'Invalid payload' }, { status: 400 });

        const shiftDate = formatDE(data.shift_date || data.date);
        const when = shiftDate ? ` am ${shiftDate}` : '';
        const requesterId = data.requesting_employee_id;
        const requesterName = data.requesting_employee_name || 'Ein Kollege';
        const targetId = data.target_employee_id;
        const targetName = data.target_employee_name || 'deinem Kollegen';

        const managers = await employeesWithPermission(base44, 'canApproveShiftSwaps');
        const managerIds = managers.map((m: any) => m.id);

        if (eventType === 'create') {
            if (!targetId) {
                const result = await pushPeople(base44, managerIds, {
                    title: 'Schicht im Tauschmarkt',
                    message: `${requesterName} bietet die Schicht${when} zur Übernahme an.`,
                    route: '/MyShifts',
                    category: 'admin',
                    relatedId: data.id,
                    dedupeMs: 6 * 60 * 60 * 1000,
                    skipIds: requesterId ? [requesterId] : [],
                });
                return Response.json({ ok: true, action: 'marketplace_managers', ...result });
            }

            const toTarget = await pushPeople(base44, [targetId], {
                title: 'Schichttausch-Anfrage',
                message: `${requesterName} möchte mit dir die Schicht${when} tauschen.`,
                route: '/MyShifts',
                category: 'schicht',
                relatedId: data.id,
            });
            const toManagers = await pushPeople(base44, managerIds, {
                title: 'Direkter Schichttausch',
                message: `${requesterName} fragt ${targetName}${when}.`,
                route: '/MyShifts',
                category: 'admin',
                relatedId: data.id,
                skipIds: requesterId ? [requesterId] : [],
            });
            return Response.json({ ok: true, target: toTarget, managers: toManagers });
        }

        if (eventType === 'update') {
            const status = data.status;
            if (!status || status === oldData?.status) {
                return Response.json({ skipped: 'status_unchanged' });
            }

            const actions: Record<string, unknown> = {};

            if (['angenommen', 'in_prüfung'].includes(status)) {
                actions.managers = await pushPeople(base44, managerIds, {
                    title: 'Tausch wartet auf Genehmigung',
                    message: `${requesterName} ↔ ${targetName}${when} — bitte genehmigen.`,
                    route: '/MyShifts',
                    category: 'admin',
                    priority: 'wichtig',
                    relatedId: data.id,
                    skipIds: requesterId ? [requesterId] : [],
                });
            }

            if (['angenommen', 'abgelehnt'].includes(status) && requesterId) {
                const accepted = status === 'angenommen';
                actions.requester = await pushPeople(base44, [requesterId], {
                    title: accepted ? 'Tausch angenommen' : 'Tausch abgelehnt',
                    message: accepted
                        ? `${targetName} hat deinen Schichttausch angenommen.`
                        : `${targetName} hat deinen Schichttausch abgelehnt.`,
                    route: '/MyShifts',
                    category: 'schicht',
                    relatedId: data.id,
                });
            }

            if (Object.keys(actions).length === 0) {
                return Response.json({ skipped: 'no_notification' });
            }
            return Response.json({ ok: true, actions });
        }

        return Response.json({ skipped: 'unhandled_event' });
    } catch (error: any) {
        console.warn('[onShiftSwapEvent] Fehler:', error?.message || error);
        return Response.json({ ok: false, error: error?.message || String(error) });
    }
});