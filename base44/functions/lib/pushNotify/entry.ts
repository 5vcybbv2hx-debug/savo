/**
 * Central push notification helper for backend functions.
 * OneSignal External User ID = Employee.id (siehe src/lib/useOneSignal.js).
 *
 * Usage:
 *   import { pushNotifyEmployee, pushNotifyManagers } from './lib/pushNotify.js';
 *   await pushNotifyEmployee(base44, employeeId, 'Titel', 'Nachricht');
 */

/**
 * Send push notification to a single employee identified by Employee.id
 */
export async function pushNotifyEmployee(base44, employeeId, title, message) {
    try {
        if (!employeeId) return;
        const employee = await base44.asServiceRole.entities.Employee.get(employeeId);
        if (!employee?.email) return;

        await base44.asServiceRole.functions.invoke('sendPushNotification', {
            title,
            message,
            external_user_id: String(employeeId),
        });
    } catch (err) {
        console.error(`[pushNotifyEmployee] Failed for employee ${employeeId}:`, err.message);
    }
}

/**
 * Send push notification to all managers (role === 'Manager' or 'admin')
 */
export async function pushNotifyManagers(base44, title, message) {
    try {
        const users = await base44.asServiceRole.entities.User.list();
        const managerEmails = users
            .filter(u => (u.role === 'admin' || u.role === 'Manager') && u.push_subscription)
            .map(u => u.email);

        if (managerEmails.length === 0) return;

        const employees = await base44.asServiceRole.entities.Employee.list();
        const targets = employees.filter(e => managerEmails.includes(e.email));

        for (const emp of targets) {
            await base44.asServiceRole.functions.invoke('sendPushNotification', {
                title,
                message,
                external_user_id: String(emp.id),
            });
        }
    } catch (err) {
        console.error('[pushNotifyManagers] Failed:', err.message);
    }
}