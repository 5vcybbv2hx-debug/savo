import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { notifyManagers } from '../../shared/notifyManagers.ts';

const TZ = 'Europe/Berlin';
const OPEN_STATUSES = ['offen', 'teilweise_eingelöst'];

function berlinDate(offsetDays = 0): string {
    const d = new Date(Date.now() + offsetDays * 86400000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

function eur(value: number): string {
    return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(value || 0);
}

export default async function (req: Request): Promise<Response> {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const vouchers = await base44.asServiceRole.entities.Voucher.filter(
            { status: { $in: OPEN_STATUSES } },
            { limit: 1000 }
        );
        const open = vouchers.items || [];
        if (open.length === 0) {
            return Response.json({ open: 0, message: 'Keine offenen Gutscheine' });
        }

        // Letzte Einlösung je Gutschein
        const ids = open.map((v: any) => v.id);
        const redemptions = await base44.asServiceRole.entities.VoucherRedemption.filter(
            { voucher_id: { $in: ids } },
            { limit: 2000 }
        );
        const lastUse = new Map<string, string>();
        for (const r of redemptions.items || []) {
            const current = lastUse.get(r.voucher_id);
            if (!current || (r.redemption_date || '') > current) lastUse.set(r.voucher_id, r.redemption_date || '');
        }

        const cutoff = berlinDate(-365);
        let total = 0;
        let staleTotal = 0;
        let staleCount = 0;
        for (const v of open) {
            const value = v.remaining_value || 0;
            total += value;
            const last = lastUse.get(v.id) || v.issue_date || '';
            if (last && last < cutoff) {
                staleTotal += value;
                staleCount++;
            }
        }

        const message = `Offene Guthaben: ${eur(total)} aus ${open.length} Gutscheinen. Seit über 12 Monaten ungenutzt: ${eur(staleTotal)} (${staleCount} Gutscheine).`;
        await notifyManagers(base44, {
            type: 'general',
            category: 'admin',
            priority: 'info',
            title: 'Gutschein-Guthaben',
            message,
            route: '/Vouchers',
        });

        return Response.json({
            notified: true,
            openCount: open.length,
            openTotal: Math.round(total * 100) / 100,
            staleCount,
            staleTotal: Math.round(staleTotal * 100) / 100,
        });
    } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
    }
}