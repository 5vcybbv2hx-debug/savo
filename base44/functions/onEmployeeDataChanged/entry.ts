import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';

const ONESIGNAL_APP_ID = '664fda20-f8c7-411a-928f-217c855bb2bb';

async function pushToEmployees(employeeIds, title, message, url) {
    if (!employeeIds || employeeIds.length === 0) return;
    const apiKey = Deno.env.get('ONESIGNAL_REST_API_KEY_2');
    if (!apiKey) throw new Error('OneSignal API-Key fehlt (ONESIGNAL_REST_API_KEY_2)');
    const res = await fetch('https://onesignal.com/api/v1/notifications', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Key ${apiKey}`
        },
        body: JSON.stringify({
            app_id: ONESIGNAL_APP_ID,
            include_aliases: { external_id: employeeIds.map(String) },
            target_channel: 'push',
            headings: { en: title, de: title },
            contents: { en: message, de: message },
            url
        })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`OneSignal API error: ${JSON.stringify(data)}`);
    return data;
}

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const denied = await requireAutomationOrAdmin(base44);
        if (denied) return denied;
        const payload = await req.json();

        const { data, old_data } = payload;
        const employeeName = data?.name || old_data?.name || 'Unbekannt';

        // Managerrechte am Benutzerkonto spiegeln: steuert die feldweisen
        // Leserechte auf sensible Mitarbeiter- und Firmendaten.
        const syncEmail = (data?.email || '').toLowerCase().trim();
        if (syncEmail && data?.role) {
            const shouldBeManager = data.role === 'Manager' && data.is_active !== false;
            const accounts = await base44.asServiceRole.entities.User.filter({ email: syncEmail });
            const account = accounts[0];
            if (account && account.is_manager !== shouldBeManager) {
                await base44.asServiceRole.entities.User.update(account.id, { is_manager: shouldBeManager });
            }
        }

        // Alle aktiven Manager/Orga-Mitarbeiter finden
        const employees = await base44.asServiceRole.entities.Employee.filter({ is_active: true });
        const managerIds = employees
            .filter(e => e.role === 'Manager' || e.role === 'Orga')
            .map(e => e.id);

        if (managerIds.length === 0) {
            return Response.json({ ok: true, message: 'No managers found' });
        }

        const profileUrl = data?.id
            ? `https://bar-shift-pro-fc3522b9.base44.app/EmployeeProfile/${data.id}`
            : 'https://bar-shift-pro-fc3522b9.base44.app/';
        await pushToEmployees(
            managerIds,
            '📋 Mitarbeiterdaten geändert',
            `${employeeName} hat seine Stammdaten aktualisiert.`,
            profileUrl
        );

        return Response.json({ ok: true, notified: managerIds.length });
    } catch (error) {
        return Response.json({ error: error.message }, { status: 500 });
    }
});