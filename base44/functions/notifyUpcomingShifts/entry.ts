/**
 * notifyUpcomingShifts — Push 60 Minuten vor Schichtbeginn (#1).
 *
 * Ersetzt die bisherige WhatsApp-Schicht-Erinnerung: eine einzige, persönliche
 * Push an den Mitarbeiter der Schicht. Läuft alle 5 Minuten, das Fenster ist
 * 50–60 Minuten vor Beginn; pro Schicht geht nur eine Meldung raus.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { berlinToday, berlinMinutes, toMinutes, pushPeople } from '../../shared/pushPermissions.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const today = berlinToday();
        const nowMin = berlinMinutes();
        const shifts = await base44.asServiceRole.entities.Shift.filter({ date: today });

        let sent = 0;
        const details: string[] = [];

        for (const shift of shifts || []) {
            if (!shift.employee_id || shift.status === 'storniert') continue;
            const start = toMinutes(shift.start_time);
            if (start === null) continue;

            const diff = start - nowMin;
            if (diff <= 50 || diff > 60) continue;

            const range = shift.end_time ? `${shift.start_time}–${shift.end_time}` : shift.start_time;
            const result = await pushPeople(base44, [shift.employee_id], {
                title: 'Schicht heute',
                message: `${range} Uhr`,
                route: '/MyShifts',
                category: 'schicht',
                relatedId: shift.id,
                dedupeMs: 6 * 60 * 60 * 1000,
            });
            sent += result.sent || 0;
            if (result.sent) details.push(`${shift.employee_name || shift.employee_id} ${range}`);
        }

        return Response.json({ ok: true, sent, details });
    } catch (error: any) {
        // Meldung darf nie durchschlagen
        console.warn('[notifyUpcomingShifts] Fehler:', error?.message || error);
        return Response.json({ ok: false, error: error?.message || String(error) });
    }
});