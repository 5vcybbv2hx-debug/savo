/**
 * dailyOpsPushes — die täglichen Manager-Meldungen in einem Lauf (08:00).
 *
 *   #8  Unbesetzte Schicht in den nächsten 3 Tagen      → canEditShifts
 *   #9  Lieferung für heute erwartet                    → canViewSuppliers
 *   #10 Inventur fällig / überfällig                    → canEditInventory
 *   #12 Eigenbedarf ohne Beleg                          → canViewAnalytics
 *   #13 Frist 3 Tage vor Fälligkeit                     → Pierre
 *   #14 Minijob bei 90 % der 603-€-Grenze               → Pierre
 *
 * Jede Prüfung läuft eigenständig: ein Fehler in einer Meldung stoppt die
 * anderen nicht.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import {
    berlinToday,
    berlinDatePlus,
    berlinMinutes,
    weekdayOf,
    formatDE,
    daysBetween,
    pushPeople,
    employeesWithPermission,
    ownerEmployees,
    employeeForUserId,
} from '../../shared/pushPermissions.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY_DEDUPE_MS = 20 * 60 * 60 * 1000;
const INVENTORY_DUE_DAYS = 30;
const INVENTORY_OVERDUE_DAYS = 45;
const MINIJOB_LIMIT = 603;   // Geringfügigkeitsgrenze 2026
const MINIJOB_RATIO = 0.9;

function euro(value: number) {
    return `${(Math.round(value * 100) / 100).toFixed(2).replace('.', ',')} €`;
}

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;

        const db = base44.asServiceRole.entities;
        const today = berlinToday();
        const out: Record<string, unknown> = {};

        // ── #8 Unbesetzte Schichten (heute + 2 Tage) ─────────────────────────
        try {
            const requirements = await db.ShiftRequirement.list();
            const gaps: { date: string; type: string; have: number; need: number }[] = [];

            // Ab 20 Uhr ist der laufende Tag durch — dann die nächsten drei Tage prüfen
            const offsets = berlinMinutes() >= 20 * 60 ? [1, 2, 3] : [0, 1, 2];

            for (const offset of offsets) {
                const date = berlinDatePlus(offset);
                const weekday = weekdayOf(date);
                const shifts = await db.Shift.filter({ date });
                const staffed = (shifts || []).filter(
                    (s: any) => s.employee_id && s.status !== 'storniert'
                );

                for (const req of requirements || []) {
                    if (req.day_of_week !== weekday) continue;
                    const need = Number(req.required_employees) || 0;
                    if (need <= 0) continue;
                    // Der Bedarf gilt pro Tag; ist eine Schichtart hinterlegt, zählt nur diese
                    const have = req.shift_type
                        ? staffed.filter((s: any) => s.shift_type === req.shift_type).length
                        : staffed.length;
                    if (have < need) gaps.push({ date, type: req.shift_type || 'Team', have, need });
                }
            }

            if (gaps.length === 0) {
                out.unfilled = { sent: 0, skipped: 'all_covered' };
            } else {
                const targets = await employeesWithPermission(base44, 'canEditShifts');
                const text = gaps.slice(0, 3).map(g => `${formatDE(g.date)} ${g.type} ${g.have}/${g.need}`).join(' · ')
                    + (gaps.length > 3 ? ` · +${gaps.length - 3} weitere` : '');
                out.unfilled = await pushPeople(base44, targets.map((t: any) => t.id), {
                    title: 'Schicht unbesetzt',
                    message: text,
                    route: '/Calendar',
                    category: 'admin',
                    priority: 'wichtig',
                    dedupeMs: DAILY_DEDUPE_MS,
                });
            }
        } catch (e: any) {
            out.unfilled = { error: e?.message };
        }

        // ── #9 Lieferung für heute erwartet ──────────────────────────────────
        try {
            const notes = await db.DeliveryNote.filter({ delivery_date: today });
            const expected = (notes || []).filter((n: any) => n.status === 'entwurf');
            if (expected.length === 0) {
                out.delivery = { sent: 0, skipped: 'none' };
            } else {
                const orders = await db.ShoppingList.filter({ status: 'bestellt' });
                const names = Array.from(new Set(expected.map((n: any) => n.supplier_name).filter(Boolean)));
                const message = `${names.join(', ') || 'Lieferung'}`
                    + ((orders || []).length ? ` · ${(orders || []).length} Artikel bestellt` : '');
                const targets = await employeesWithPermission(base44, 'canViewSuppliers');
                out.delivery = await pushPeople(base44, targets.map((t: any) => t.id), {
                    title: 'Lieferung heute',
                    message,
                    route: '/Warehouse',
                    category: 'admin',
                    dedupeMs: DAILY_DEDUPE_MS,
                });
            }
        } catch (e: any) {
            out.delivery = { error: e?.message };
        }

        // ── #10 Inventur fällig / überfällig ─────────────────────────────────
        try {
            const res = await db.InventorySession.list('-date', 5);
            const list = Array.isArray(res) ? res : (res?.items || []);
            const lastDate = list?.[0]?.date ? String(list[0].date).slice(0, 10) : null;
            const age = lastDate ? daysBetween(lastDate, today) : null;
            const due = age === null ? true : age >= INVENTORY_DUE_DAYS;

            if (!due) {
                out.inventory = { sent: 0, skipped: 'not_due' };
            } else {
                const overdue = age !== null && age >= INVENTORY_OVERDUE_DAYS;
                const message = lastDate
                    ? `Letzte Inventur: ${formatDE(lastDate)} (${age} Tage her)`
                    : 'Noch keine Inventur erfasst';
                const targets = await employeesWithPermission(base44, 'canEditInventory');
                out.inventory = await pushPeople(base44, targets.map((t: any) => t.id), {
                    title: overdue ? 'Inventur überfällig' : 'Inventur fällig',
                    message,
                    route: '/Inventory',
                    category: 'admin',
                    dedupeMs: 6 * DAY_MS,
                });
            }
        } catch (e: any) {
            out.inventory = { error: e?.message };
        }

        // ── #12 Eigenbedarf ohne Beleg ───────────────────────────────────────
        try {
            const from = berlinDatePlus(-2);
            const revenues = await db.DailyRevenue.filter({ date: { $gte: from } });
            const withOwn = (revenues || []).filter((r: any) => Number(r.own_consumption) > 0);

            const missing: any[] = [];
            for (const revenue of withOwn) {
                const receipts = await db.AccountingReceipt.filter({ receipt_date: revenue.date });
                if ((receipts || []).length === 0) missing.push(revenue);
            }

            if (missing.length === 0) {
                out.ownConsumption = { sent: 0, skipped: 'none' };
            } else {
                const targets = await employeesWithPermission(base44, 'canViewAnalytics');
                const skipIds: string[] = [];
                for (const revenue of missing) {
                    const melder = await employeeForUserId(base44, revenue.created_by_id);
                    if (melder) skipIds.push(melder.id);
                }
                const total = missing.reduce((sum, r) => sum + Number(r.own_consumption || 0), 0);
                const label = missing.length === 1 ? formatDE(missing[0].date) : `${missing.length} Tage`;
                out.ownConsumption = await pushPeople(base44, targets.map((t: any) => t.id), {
                    title: 'Eigenbedarf ohne Beleg',
                    message: `${label}: Eigenbedarf ${euro(total)} ohne Beleg`,
                    route: '/AccountingReceipts',
                    category: 'admin',
                    dedupeMs: DAILY_DEDUPE_MS,
                    skipIds,
                });
            }
        } catch (e: any) {
            out.ownConsumption = { error: e?.message };
        }

        // ── #13 Frist 3 Tage vor Fälligkeit ──────────────────────────────────
        try {
            const posts = await db.OffenerPosten.filter({ status: { $in: ['offen', 'geplant'] } });
            const soon = (posts || []).filter((p: any) => {
                if (!p.faelligkeit) return false;
                const days = daysBetween(today, String(p.faelligkeit).slice(0, 10));
                return days >= 0 && days <= 3;
            });

            if (soon.length === 0) {
                out.deadline = { sent: 0, skipped: 'none' };
            } else {
                const owners = await ownerEmployees(base44);
                const first = soon[0];
                const message = `${first.titel || 'Posten'}: fällig ${formatDE(first.faelligkeit)}`
                    + (soon.length > 1 ? ` · +${soon.length - 1} weitere` : '');
                out.deadline = await pushPeople(base44, owners.map((o: any) => o.id), {
                    title: 'Frist naht',
                    message,
                    route: '/AccountingPayables',
                    category: 'admin',
                    priority: 'wichtig',
                    dedupeMs: DAILY_DEDUPE_MS,
                });
            }
        } catch (e: any) {
            out.deadline = { error: e?.message };
        }

        // ── #14 Minijob bei 90 % der Grenze ──────────────────────────────────
        try {
            const month = today.slice(0, 7);
            const employees = await db.Employee.filter({ is_active: true });
            const entries = await db.TimeEntry.filter({ date: { $gte: `${month}-01` } });
            const owners = await ownerEmployees(base44);

            const hits: { name: string; earnings: number }[] = [];
            for (const employee of employees || []) {
                const isMinijob = employee.contract_type === 'Minijob'
                    || (!employee.contract_type && employee.role === 'Aushilfe');
                if (!isMinijob) continue;

                const hours = (entries || [])
                    .filter((entry: any) => entry.employee_id === employee.id)
                    .reduce((sum: number, entry: any) => sum + (Number(entry.total_hours) || 0), 0);
                const rate = Number(employee.hourly_rate) || 16;
                const earnings = Math.round(hours * rate * 100) / 100;
                if (earnings >= MINIJOB_LIMIT * MINIJOB_RATIO) hits.push({ name: employee.name, earnings });
            }

            if (hits.length === 0) {
                out.minijob = { sent: 0, skipped: 'none' };
            } else {
                const list = hits.map(h => `${h.name} ${euro(h.earnings)}`).join(', ');
                out.minijob = await pushPeople(base44, owners.map((o: any) => o.id), {
                    title: 'Minijob-Grenze',
                    message: `90 % von 603 € erreicht: ${list}`,
                    route: '/MinijobCheck',
                    category: 'admin',
                    dedupeMs: 20 * DAY_MS,
                });
            }
        } catch (e: any) {
            out.minijob = { error: e?.message };
        }

        return Response.json({ ok: true, date: today, ...out });
    } catch (error: any) {
        console.warn('[dailyOpsPushes] Fehler:', error?.message || error);
        return Response.json({ ok: false, error: error?.message || String(error) });
    }
});