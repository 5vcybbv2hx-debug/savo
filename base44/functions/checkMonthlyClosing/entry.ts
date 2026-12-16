import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { notifyManagers } from '../../shared/notifyManagers.ts';
import { berlinDate, germanDate, weekdayOf } from '../../shared/berlinDate.ts';

const MONTH_NAMES = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export default async function (req: Request): Promise<Response> {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const today = berlinDate(0);
        const [todayYear, todayMonth] = today.split('-').map(Number);

        // Vormonat bestimmen
        const prev = new Date(Date.UTC(todayYear, todayMonth - 2, 1));
        const year = prev.getUTCFullYear();
        const month = prev.getUTCMonth() + 1;
        const monthKey = `${year}-${String(month).padStart(2, '0')}`;
        const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const start = `${monthKey}-01`;
        const end = `${monthKey}-${String(daysInMonth).padStart(2, '0')}`;
        const label = `${MONTH_NAMES[month - 1]} ${year}`;

        // Bereits fertig oder versendet → nichts zu erinnern
        const closing = await base44.asServiceRole.entities.MonatsabschlussBuchhaltung.filter({ month: monthKey }, { limit: 1 });
        const closingStatus = closing.items?.[0]?.status;
        if (closingStatus === 'fertig' || closingStatus === 'versendet') {
            return Response.json({ skipped: `Abschluss ${monthKey} bereits ${closingStatus}`, month: monthKey });
        }

        // Kasse: erwartete Buchungstage (ohne Montage) gegen gebuchte Tage
        let expected = 0;
        for (let day = 1; day <= daysInMonth; day++) {
            if (weekdayOf(year, month, day) !== 1) expected++;
        }
        const revenues = await base44.asServiceRole.entities.DailyRevenue.filter(
            { date: { $gte: start, $lte: end } },
            { limit: 100 }
        );
        const bookedDates = new Set((revenues.items || []).map((r: any) => r.date));
        const missingDays = Math.max(0, expected - bookedDates.size);

        const openReceipts = await base44.asServiceRole.entities.AccountingReceipt.count({
            receipt_date: { $gte: start, $lte: end },
            status: { $in: ['neu', 'ki_erkannt', 'pruefung'] },
        });
        const openCashbook = await base44.asServiceRole.entities.CashbookEntry.count({
            date: { $gte: start, $lte: end },
            status: 'offen',
        });

        const parts: string[] = [];
        if (missingDays > 0) parts.push(`${missingDays} Tagesabschlüsse fehlen`);
        if (openReceipts > 0) parts.push(`${openReceipts} Belege ungeprüft`);
        if (openCashbook > 0) parts.push(`${openCashbook} Kassenbuch-Einträge offen`);

        if (parts.length === 0) {
            return Response.json({ ok: true, month: monthKey, message: 'Nichts offen' });
        }

        const faellig = `${todayYear}-${String(todayMonth).padStart(2, '0')}-10`;
        await notifyManagers(base44, {
            type: 'alert',
            category: 'admin',
            priority: 'wichtig',
            title: `Monatsabschluss ${label}`,
            message: `${label}: ${parts.join(' · ')}. Fällig beim Steuerberater am ${germanDate(faellig)}.`,
            route: '/AccountingDashboard?tab=steuerberater',
        });

        return Response.json({
            notified: true,
            month: monthKey,
            expected,
            booked: bookedDates.size,
            missingDays,
            openReceipts,
            openCashbook,
        });
    } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
    }
}