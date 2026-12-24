/**
 * pushPermissions.ts — gemeinsame Basis für alle personenbezogenen Pushes.
 *
 * Regeln, die hier zentral gelten:
 *  - Versand läuft ausschließlich über den bestehenden Helfer
 *    `functions/lib/oneSignalNotify` (setzt `url` + `data.route`).
 *  - Empfänger werden über die Rechte aus dem Personalstamm ermittelt
 *    (Registry-Override → Legacy-Boolean → Rollen-Matrix). Nie "an alle".
 *  - Kein Duplikat innerhalb einer Minute (pro Empfänger, Titel und Bezug).
 *  - Fehler werden still abgefangen — das Speichern der Fachdaten darf nie
 *    an einer Benachrichtigung scheitern.
 */

import { pushToEmployees as oneSignalPush } from './oneSignalNotify.ts';

export const TZ = 'Europe/Berlin';
export const APP_URL = 'https://bar-shift-pro-fc3522b9.base44.app';
export const DEDUPE_MS = 60 * 1000;

// ── Europe/Berlin Zeithelfer (DST-sicher) ────────────────────────────────────

function berlinParts(epoch: number = Date.now()) {
    const fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: TZ,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
    });
    const map: Record<string, string> = {};
    for (const p of fmt.formatToParts(new Date(epoch))) map[p.type] = p.value;
    if (map.hour === '24') map.hour = '00';
    return map;
}

/** Heutiges Datum in Berlin als 'YYYY-MM-DD'. */
export function berlinToday(epoch: number = Date.now()): string {
    const p = berlinParts(epoch);
    return `${p.year}-${p.month}-${p.day}`;
}

/** Aktuelle Uhrzeit in Berlin als Minuten seit Mitternacht. */
export function berlinMinutes(epoch: number = Date.now()): number {
    const p = berlinParts(epoch);
    return parseInt(p.hour, 10) * 60 + parseInt(p.minute, 10);
}

/** Datum in Berlin, um `days` Tage verschoben, als 'YYYY-MM-DD'. */
export function berlinDatePlus(days: number, epoch: number = Date.now()): string {
    const p = berlinParts(epoch);
    const d = new Date(Date.UTC(parseInt(p.year, 10), parseInt(p.month, 10) - 1, parseInt(p.day, 10), 12));
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' → 'DD.MM.YYYY'. */
export function formatDE(dateStr?: string | null): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(dateStr || '');
}

/** 'HH:MM' → Minuten seit Mitternacht. */
export function toMinutes(time?: string | null): number | null {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(time || ''));
    return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
}

/** Wochentag als deutscher Name (für ShiftRequirement.day_of_week). */
export function weekdayOf(dateStr: string): string {
    const d = new Date(`${dateStr}T12:00:00Z`);
    const name = new Intl.DateTimeFormat('de-DE', { weekday: 'long', timeZone: TZ }).format(d);
    return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Tage zwischen zwei 'YYYY-MM-DD' (b negativ = Vergangenheit). */
export function daysBetween(from: string, to: string): number {
    const a = Date.parse(`${from}T12:00:00Z`);
    const b = Date.parse(`${to}T12:00:00Z`);
    if (Number.isNaN(a) || Number.isNaN(b)) return 0;
    return Math.round((b - a) / 86400000);
}

/** Trigger-Payload normalisieren (neue Entity-Trigger und migrierte Automationen). */
export function parseEntityPayload(body: any) {
    return {
        eventType: body?.event?.type || body?.event_type || null,
        data: body?.data || body?.old_data || null,
        oldData: body?.old_data || null,
        changedFields: Array.isArray(body?.changed_fields) ? body.changed_fields : null,
    };
}

// ── Rechte ───────────────────────────────────────────────────────────────────
// Spiegel des relevanten Ausschnitts aus src/components/auth/roleConfig.jsx.
// Nur die Rechte, die für Push-Empfänger gebraucht werden.

const MATRIX: Record<string, string[]> = {
    canEditShifts: ['Manager'],
    canApproveShiftSwaps: ['Manager'],
    canViewSuppliers: ['Manager', 'Barkeeper'],
    canViewInventory: ['Manager', 'Barkeeper', 'Aushilfe'],
    canEditInventory: ['Manager', 'Barkeeper'],
    canViewAnalytics: ['Manager'],
    canViewAccounting: ['Manager'],
    canViewAccountingReceipts: ['Manager'],
    canViewAccountingCreditors: ['Manager'],
    canViewTeamTimeEntries: ['Manager'],
    canApproveTimeEntries: ['Manager'],
    canCorrectTimeEntries: ['Manager'],
};

const REGISTRY_MAP: Record<string, { key: string; level: 'view' | 'edit' }> = {
    canEditShifts: { key: 'shifts_edit', level: 'edit' },
    canApproveShiftSwaps: { key: 'shifts_swap_approve', level: 'edit' },
    canViewSuppliers: { key: 'shopping_suppliers', level: 'view' },
    canViewInventory: { key: 'inventory_sessions', level: 'view' },
    canEditInventory: { key: 'inventory_sessions', level: 'edit' },
    canViewAnalytics: { key: 'reports_analysis', level: 'view' },
    canViewAccounting: { key: 'accounting_dashboard', level: 'view' },
    canViewAccountingReceipts: { key: 'accounting_receipts_view', level: 'view' },
    canViewAccountingCreditors: { key: 'accounting_creditors_view', level: 'view' },
    canViewTeamTimeEntries: { key: 'time_team', level: 'view' },
    canApproveTimeEntries: { key: 'time_approvals', level: 'edit' },
    canCorrectTimeEntries: { key: 'time_corrections', level: 'edit' },
};

/**
 * Hat dieser Mitarbeiter das Recht? Reihenfolge wie in der App:
 * Registry-Override → Legacy-Boolean → Rollen-Matrix.
 */
export function hasPermission(employee: any, permKey: string, isAdminUser = false): boolean {
    if (isAdminUser) return true;
    if (!employee) return false;
    const perms = employee.permissions || {};

    const map = REGISTRY_MAP[permKey];
    if (map && map.key in perms) {
        const level = perms[map.key];
        if (level === 'edit') return true;
        if (level === 'view') return map.level === 'view';
        return false; // 'none' / false = ausdrücklich entzogen
    }

    if (typeof perms[permKey] === 'boolean') return perms[permKey];

    return (MATRIX[permKey] || []).includes(employee.role);
}

async function adminEmails(base44: any): Promise<string[]> {
    const users = await base44.asServiceRole.entities.User.list();
    return (users || [])
        .filter((u: any) => u.role === 'admin')
        .map((u: any) => (u.email || '').toLowerCase())
        .filter(Boolean);
}

/** Alle aktiven Mitarbeiter mit diesem Recht (Personalstamm). */
export async function employeesWithPermission(base44: any, permKey: string) {
    const [employees, admins] = await Promise.all([
        base44.asServiceRole.entities.Employee.filter({ is_active: true }),
        adminEmails(base44),
    ]);
    return (employees || []).filter((e: any) =>
        hasPermission(e, permKey, admins.includes((e.email || '').toLowerCase()))
    );
}

/** Pierre (Betreiber). Fällt auf die Admin-Konten zurück, falls kein Eintrag existiert. */
export async function ownerEmployees(base44: any) {
    const employees = await base44.asServiceRole.entities.Employee.filter({ is_active: true });
    const pierre = (employees || []).filter((e: any) => /^pierre\b/i.test(e.name || ''));
    if (pierre.length > 0) return pierre;
    const admins = await adminEmails(base44);
    return (employees || []).filter((e: any) => admins.includes((e.email || '').toLowerCase()));
}

/**
 * Fester Empfänger der täglichen Manager-Warnungen: Pierre Hugendubel.
 * Die vier Warnungen (Minijob-Grenze, Eigenbedarf ohne Beleg, Inventur fällig,
 * Schicht unbesetzt) gehen ausschließlich an ihn.
 */
export const DAILY_OPS_RECIPIENT_ID = '6956ee399bcc60ae02132395';
export const DAILY_OPS_RECIPIENT_EMAIL = 'info@savo-lounge-club.de';

/** Genau ein Empfänger (Pierre) — per Mitarbeiter-ID, Fallback E-Mail. */
export async function dailyOpsRecipient(base44: any): Promise<string[]> {
    const employees = await base44.asServiceRole.entities.Employee.filter({ is_active: true });
    const list = employees || [];
    const hit = list.find((e: any) => e.id === DAILY_OPS_RECIPIENT_ID)
        || list.find((e: any) => (e.email || '').toLowerCase() === DAILY_OPS_RECIPIENT_EMAIL);
    return [hit?.id || DAILY_OPS_RECIPIENT_ID];
}

/** Mitarbeiter zu einer User-ID (für "Melder nie benachrichtigen"). */
export async function employeeForUserId(base44: any, userId?: string | null) {
    if (!userId) return null;
    try {
        const user = await base44.asServiceRole.entities.User.get(userId);
        const email = (user?.email || '').toLowerCase();
        if (!email) return null;
        const list = await base44.asServiceRole.entities.Employee.filter({ email });
        return (list || []).find((e: any) => e.is_active !== false) || null;
    } catch {
        return null;
    }
}

/** Mitarbeiter zu einer E-Mail. */
export async function employeeForEmail(base44: any, email?: string | null) {
    if (!email) return null;
    const list = await base44.asServiceRole.entities.Employee.filter({ email: String(email).toLowerCase() });
    return (list || []).find((e: any) => e.is_active !== false) || null;
}

// ── Versand ──────────────────────────────────────────────────────────────────

type PushOptions = {
    title: string;
    message: string;
    route: string;
    category?: string;
    type?: string;
    priority?: string;
    relatedId?: string;
    dedupeMs?: number;
    skipIds?: string[];
};

/**
 * In-App-Meldung + Push an genau diese Mitarbeiter.
 * Duplikate innerhalb von `dedupeMs` (Standard: 1 Minute) werden übersprungen.
 */
export async function pushPeople(base44: any, employeeIds: (string | null | undefined)[], opts: PushOptions) {
    try {
        const skip = new Set((opts.skipIds || []).filter(Boolean) as string[]);
        const ids = Array.from(new Set((employeeIds || []).filter(Boolean).filter(id => !skip.has(id as string)))) as string[];
        if (ids.length === 0) return { sent: 0, skipped: 'no_recipients' };

        const since = Date.now() - (opts.dedupeMs ?? DEDUPE_MS);
        const targets: string[] = [];

        for (const id of ids) {
            const res = await base44.asServiceRole.entities.Notification.filter(
                { recipient_id: id, title: opts.title, related_id: opts.relatedId || '' },
                '-created_date',
                5
            );
            const list = Array.isArray(res) ? res : (res?.items || []);
            const recent = list.some((n: any) => n?.created_date && new Date(n.created_date).getTime() >= since);
            if (!recent) targets.push(id);
        }

        if (targets.length === 0) return { sent: 0, skipped: 'duplicate' };

        for (const id of targets) {
            await base44.asServiceRole.entities.Notification.create({
                type: opts.type || 'general',
                category: opts.category || 'schicht',
                priority: opts.priority || 'info',
                title: opts.title,
                message: opts.message,
                related_id: opts.relatedId || '',
                url: opts.route || '',
                recipient_id: id,
                read_by: [],
            });
        }

        const url = opts.route.startsWith('http') ? opts.route : `${APP_URL}${opts.route}`;
        await oneSignalPush(targets, opts.title, opts.message, url);

        return { sent: targets.length };
    } catch (error: any) {
        // Meldung darf nie durchschlagen
        console.warn('[push] Versand fehlgeschlagen:', error?.message || error);
        return { sent: 0, error: error?.message || String(error) };
    }
}