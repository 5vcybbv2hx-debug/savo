/**
 * dailyBriefingPush — eine Push morgens um 10:00 an alle, die heute Schicht
 * haben, wenn heute ein Event oder eine Reservierungsspitze ansteht (#6).
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { berlinToday, pushPeople } from '../../shared/pushPermissions.ts';

const PEAK_GUESTS = 25; // ab dieser Gästezahl gilt der Tag als Reservierungsspitze

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const today = berlinToday();
        const db = base44.asServiceRole.entities;

        const shifts = await db.Shift.filter({ date: today });
        const onDuty = (shifts || []).filter((s: any) => s.employee_id && s.status !== 'storniert');
        if (onDuty.length === 0) return Response.json({ ok: true, skipped: 'no_shifts_today' });

        const events = await db.Event.filter({ date: today });
        const confirmed = (events || []).filter((e: any) => e.status === 'Bestätigt');

        const reservations = await db.Reservation.filter({ date: today });
        const active = (reservations || []).filter(
            (r: any) => !r.is_archived && ['vorgemerkt', 'bestätigt', 'erschienen'].includes(r.status)
        );
        const guests = active.reduce((sum: number, r: any) => sum + (Number(r.guests) || 0), 0);

        const parts: string[] = [];
        if (confirmed.length === 1) parts.push(`Event: ${confirmed[0].title}`);
        else if (confirmed.length > 1) parts.push(`${confirmed.length} Events`);
        if (guests >= PEAK_GUESTS) parts.push(`${guests} Gäste reserviert`);

        if (parts.length === 0) return Response.json({ ok: true, skipped: 'no_highlight' });

        const result = await pushPeople(base44, onDuty.map((s: any) => s.employee_id), {
            title: 'Heute im SAVO',
            message: parts.join(' · '),
            route: '/Heute',
            category: 'schicht',
            dedupeMs: 12 * 60 * 60 * 1000,
        });

        return Response.json({ ok: true, ...result });
    } catch (error: any) {
        console.warn('[dailyBriefingPush] Fehler:', error?.message || error);
        return Response.json({ ok: false, error: error?.message || String(error) });
    }
});