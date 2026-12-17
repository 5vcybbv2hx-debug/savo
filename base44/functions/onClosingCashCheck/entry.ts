/**
 * onClosingCashCheck — Bargeldabweichung im Tagesabschluss (#11).
 *
 * Vergleicht das gezählte Bargeld (ClosingSession.cash_amount) mit dem
 * erwarteten Bargeld des Tagesabschlusses (DailyRevenue.revenue_cash).
 * Über der Schwelle geht eine Meldung an Pierre — nicht an den Melder.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { parseEntityPayload, formatDE, pushPeople, ownerEmployees, employeeForUserId } from '../../shared/pushPermissions.ts';

const CASH_THRESHOLD = 10; // Euro

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const { eventType, data, oldData } = parseEntityPayload(await req.json());
        if (eventType !== 'update' || !data?.date) {
            return Response.json({ skipped: 'not_relevant' });
        }
        // Nur beim Abschließen prüfen
        if (data.is_complete !== true || oldData?.is_complete === true) {
            return Response.json({ skipped: 'not_completed_now' });
        }

        const counted = Number(data.cash_amount);
        if (!Number.isFinite(counted)) return Response.json({ skipped: 'no_cash_amount' });

        const revenues = await base44.asServiceRole.entities.DailyRevenue.filter({ date: data.date });
        const expected = Number((revenues || [])[0]?.revenue_cash) || 0;
        if (expected <= 0) return Response.json({ skipped: 'no_daily_revenue' });

        const diff = Math.round((counted - expected) * 100) / 100;
        if (Math.abs(diff) < CASH_THRESHOLD) {
            return Response.json({ skipped: 'within_threshold', diff });
        }

        const owners = await ownerEmployees(base44);
        const melder = await employeeForUserId(base44, data.created_by_id);
        const sign = diff > 0 ? '+' : '−';
        const amount = Math.abs(diff).toFixed(2).replace('.', ',');

        const result = await pushPeople(base44, owners.map((o: any) => o.id), {
            title: 'Kassenabweichung',
            message: `${formatDE(data.date)}: ${sign}${amount} € (gezählt ${counted.toFixed(2).replace('.', ',')} €, erwartet ${expected.toFixed(2).replace('.', ',')} €)`,
            route: '/DailyAnalysis',
            category: 'admin',
            priority: 'wichtig',
            relatedId: data.id,
            dedupeMs: 12 * 60 * 60 * 1000,
            skipIds: melder ? [melder.id] : [],
        });

        return Response.json({ ok: true, diff, ...result });
    } catch (error: any) {
        console.warn('[onClosingCashCheck] Fehler:', error?.message || error);
        return Response.json({ ok: false, error: error?.message || String(error) });
    }
});