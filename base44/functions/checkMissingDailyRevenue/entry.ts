import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { notifyManagers } from '../../shared/notifyManagers.ts';
import { berlinDate, germanDate, weekdayOfIso } from '../../shared/berlinDate.ts';

export default async function (req: Request): Promise<Response> {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const yesterday = berlinDate(-1);

        // Montag = Ruhetag — kein Tagesabschluss erwartet
        if (weekdayOfIso(yesterday) === 1) {
            return Response.json({ skipped: 'Montag (Ruhetag)', date: yesterday });
        }

        // Ohne Schicht war die Bar geschlossen — kein Abschluss erwartet
        const shifts = await base44.asServiceRole.entities.Shift.filter({ date: yesterday }, { limit: 1 });
        if (!shifts.items || shifts.items.length === 0) {
            return Response.json({ skipped: 'keine Schicht an diesem Tag', date: yesterday });
        }

        const revenues = await base44.asServiceRole.entities.DailyRevenue.filter({ date: yesterday }, { limit: 1 });
        if (revenues.items && revenues.items.length > 0) {
            return Response.json({ ok: true, date: yesterday });
        }

        const message = `Für ${germanDate(yesterday)} ist kein Tagesumsatz gebucht. Bitte den Z-Abschlag nachtragen.`;
        await notifyManagers(base44, {
            type: 'alert',
            category: 'admin',
            priority: 'wichtig',
            title: 'Tagesabschluss fehlt',
            message,
            route: '/DailyAnalysis',
        });

        return Response.json({ notified: true, date: yesterday });
    } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
    }
}