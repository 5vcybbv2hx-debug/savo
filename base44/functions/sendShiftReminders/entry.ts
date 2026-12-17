/**
 * sendShiftReminders — stillgelegt.
 *
 * Die WhatsApp-Schicht-Erinnerung ist durch die persönliche Push 60 Minuten vor
 * Schichtbeginn ersetzt (`notifyUpcomingShifts`). Damit nichts doppelt kommt,
 * versendet diese Funktion keine Nachrichten mehr.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';

Deno.serve(async (req) => {
    const base44 = createClientFromRequest(req);
    const denied = await requireAutomationOrAdmin(base44);
    if (denied) return denied;

    return Response.json({
        ok: true,
        deprecated: true,
        replaced_by: 'notifyUpcomingShifts',
        sent: 0,
    });
});