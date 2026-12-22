/**
 * missingClockInPush — 15 Minuten nach Schichtstart ohne Stempel (#7).
 *
 * Empfänger: alle mit Freigabe-Recht auf Zeiteinträge (Personalstamm).
 * Eine freigegebene (stornierte) Schicht zählt nicht. Läuft alle 5 Minuten.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { berlinToday, berlinMinutes, toMinutes, pushPeople, employeesWithPermission } from '../../shared/pushPermissions.ts';

const GRACE_MIN = 15;      // 15 Minuten nach Schichtstart
const LOOKBACK_MIN = 180;  // danach nicht mehr erneut prüfen

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const today = berlinToday();
        const nowMin = berlinMinutes();
        const shifts = await base44.asServiceRole.entities.Shift.filter({ date: today });

        const candidates = (shifts || []).filter((s: any) => {
            if (!s.employee_id) return false;
            if (s.status === 'storniert') return false; // frei gegeben → keine Meldung
            const start = toMinutes(s.start_time);
            if (start === null) return false;
            const since = nowMin - start;
            return since >= GRACE_MIN && since <= GRACE_MIN + LOOKBACK_MIN;
        });
        if (candidates.length === 0) return Response.json({ ok: true, sent: 0, checked: 0 });

        const managers = await employeesWithPermission(base44, 'canApproveTimeEntries');
        const managerIds = managers.map((m: any) => m.id);

        let sent = 0;
        for (const shift of candidates) {
            const clock = await base44.asServiceRole.entities.ClockEntry.filter({
                employee_id: shift.employee_id,
                status: { $in: ['clocked_in', 'on_break'] },
            });
            if ((clock || []).length > 0) continue;

            const entries = await base44.asServiceRole.entities.TimeEntry.filter({
                employee_id: shift.employee_id,
                date: today,
            });
            if ((entries || []).length > 0) continue;

            const result = await pushPeople(base44, managerIds, {
                title: 'Kein Stempel',
                message: `${shift.employee_name || 'Ein Mitarbeiter'} ist seit ${shift.start_time} Uhr auf Schicht — noch kein Stempel.`,
                route: '/MyShifts',
                category: 'admin',
                priority: 'wichtig',
                relatedId: shift.id,
                dedupeMs: 12 * 60 * 60 * 1000,
            });
            sent += result.sent || 0;
        }

        return Response.json({ ok: true, sent, checked: candidates.length });
    } catch (error: any) {
        console.warn('[missingClockInPush] Fehler:', error?.message || error);
        return Response.json({ ok: false, error: error?.message || String(error) });
    }
});