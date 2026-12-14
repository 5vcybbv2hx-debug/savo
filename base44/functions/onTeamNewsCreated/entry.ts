import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';

const ONESIGNAL_APP_ID = '664fda20-f8c7-411a-928f-217c855bb2bb';
const URL_HOME = 'https://bar-shift-pro-fc3522b9.base44.app/';

async function pushToEmployees(employeeIds, title, message, url) {
    if (!employeeIds || employeeIds.length === 0) return null;
    const apiKey = Deno.env.get('ONESIGNAL_REST_API_KEY_2');
    if (!apiKey) throw new Error('OneSignal API-Key fehlt (ONESIGNAL_REST_API_KEY_2)');
    const payload = {
        app_id: ONESIGNAL_APP_ID,
        include_aliases: { external_id: employeeIds.map(String) },
        target_channel: 'push',
        headings: { en: title, de: title },
        contents: { en: message, de: message }
    };
    if (url) payload.url = url;
    const res = await fetch('https://onesignal.com/api/v1/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Key ${apiKey}` },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
        const errStr = JSON.stringify(data);
        if (/invalid_aliases/i.test(errStr)) return { skipped: true, reason: 'invalid_aliases' };
        throw new Error(`OneSignal API error: ${errStr}`);
    }
    return data;
}

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        // Nur Workflow (App-Admin) oder Admin — anonyme Aufrufe dürfen keinen
        // Massen-Push im Namen des Chefs auslösen.
        const guard = await requireAutomationOrAdmin(base44);
        if (guard) return guard;
        const body = await req.json().catch(() => ({}));
        const payload = body?.args?.data || body?.data || body?.args || body || {};
        const newsId = payload.id || payload.record_id;

        // Inhalt kommt ausschließlich aus der Datenbank — niemals aus dem Request-Body.
        // Sonst könnte jeder anonym beliebige "Chef"-Pushes versenden.
        if (!newsId) return Response.json({ message: 'No record id — no push' }, { status: 400 });
        const news = await base44.asServiceRole.entities.NewsItem.get(newsId).catch(() => null);
        if (!news) return Response.json({ message: 'NewsItem not found' }, { status: 404 });

        // Nur aktive NewsItems pushen
        if (news.is_active !== true) return Response.json({ message: 'NewsItem not active — no push' });

        const title = '📣 Neue Info vom Chef';
        const message = (news.title || 'Neue Info im Team-Board.').slice(0, 200);
        const employees = await base44.asServiceRole.entities.Employee.filter({ is_active: true });
        const employeeIds = employees.map(e => e.id);

        await pushToEmployees(employeeIds, title, message, URL_HOME);

        return Response.json({ success: true, notified: employeeIds.length });
    } catch (error) {
        console.error('[onTeamNewsCreated] Error:', error);
        return Response.json({ error: error.message }, { status: 500 });
    }
});