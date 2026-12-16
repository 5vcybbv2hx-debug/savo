/**
 * notifyManagers.ts — gemeinsame Manager-Benachrichtigung für geplante Prüf-Funktionen.
 *
 * Legt eine In-App-Benachrichtigung (Glocke) an und schickt zusätzlich einen Push
 * an die Geräte aller Manager/Admins (OneSignal External ID = Employee.id).
 */

export async function notifyManagers(base44: any, { type = 'alert', category = 'admin', priority = 'wichtig', title, message, route = '/' }: {
    type?: string;
    category?: string;
    priority?: string;
    title: string;
    message: string;
    route?: string;
}) {
    await base44.asServiceRole.entities.Notification.create({
        type,
        category,
        priority,
        title,
        message,
        target_roles: ['admin', 'Manager'],
        read_by: [],
    });

    const users = await base44.asServiceRole.entities.User.list();
    const managerEmails = users
        .filter((u: any) => u.role === 'admin' || u.role === 'Manager')
        .map((u: any) => (u.email || '').toLowerCase())
        .filter(Boolean);

    if (managerEmails.length === 0) return;

    const employees = await base44.asServiceRole.entities.Employee.filter({ is_active: true });
    const targets = employees.filter((e: any) => managerEmails.includes((e.email || '').toLowerCase()));

    await Promise.allSettled(
        targets.map((emp: any) =>
            base44.asServiceRole.functions.invoke('sendPushNotification', {
                title,
                message,
                external_user_id: String(emp.id),
                url: route,
            })
        )
    );
}