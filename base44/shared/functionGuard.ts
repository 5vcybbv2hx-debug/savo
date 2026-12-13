/**
 * functionGuard.ts — gemeinsame Aufrufer-Prüfungen für Backend-Funktionen.
 *
 * Hintergrund: Frontend-Prüfungen sind nur UX. Jede sensible Funktion muss
 * ihren Aufrufer serverseitig verifizieren.
 */

export const ADMIN_ROLE = 'admin';
export const MANAGER_ROLE = 'Manager';

/** Angemeldeter Nutzer oder null (kein Throw bei fehlender Session). */
export async function getCaller(base44: any) {
    try {
        return await base44.auth.me();
    } catch {
        return null;
    }
}

/** Admin (Plattform-Rolle) oder Manager-Mitarbeiter. */
export async function isManagerOrAdmin(base44: any): Promise<boolean> {
    const user = await getCaller(base44);
    if (!user) return false;
    if (user.role === ADMIN_ROLE) return true;
    const employees = await base44.asServiceRole.entities.Employee.filter({
        email: user.email,
        is_active: true,
    });
    return employees?.[0]?.role === MANAGER_ROLE;
}

/** Nur Admin (Plattform-Rolle). */
export async function isAdmin(base44: any): Promise<boolean> {
    const user = await getCaller(base44);
    return user?.role === ADMIN_ROLE;
}

/**
 * True, wenn in Europe/Berlin gerade der angegebene Wochentag ist
 * (z. B. 'Sun' für einen wöchentlichen Cron-Lauf).
 * Wird nur für Funktionen genutzt, die ausschließlich per Zeitplan laufen
 * und deshalb keine Nutzer-Session mitbringen.
 */
export function isBerlinWeekday(short: 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat'): boolean {
    const today = new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        timeZone: 'Europe/Berlin',
    }).format(new Date());
    return today === short;
}

export const forbidden = (message = 'Forbidden') =>
    Response.json({ error: message }, { status: 403 });

export const unauthorized = (message = 'Unauthorized') =>
    Response.json({ error: message }, { status: 401 });