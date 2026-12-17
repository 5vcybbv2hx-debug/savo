import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { requireAutomationOrAdmin } from '../../shared/functionGuard.ts';
import { pushPeople } from '../../shared/pushPermissions.ts';

const ONESIGNAL_APP_ID = '664fda20-f8c7-411a-928f-217c855bb2bb';

async function pushToEmployee(employeeId, title, message, url) {
    if (!employeeId) return;
    const apiKey = Deno.env.get('ONESIGNAL_REST_API_KEY_2');
    if (!apiKey) throw new Error('OneSignal API-Key fehlt (ONESIGNAL_REST_API_KEY_2)');
    const res = await fetch('https://onesignal.com/api/v1/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Key ${apiKey}` },
        body: JSON.stringify({
            app_id: ONESIGNAL_APP_ID,
            include_aliases: { external_id: [String(employeeId)] },
            target_channel: 'push',
            headings: { en: title, de: title },
            contents: { en: message, de: message },
            url,
            data: url ? { route: url } : undefined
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
        const body = await req.json();
        const { event, data, old_data } = body;

        if (event?.type !== 'update') return Response.json({ message: 'Not an update event' });

        const status = data?.status;
        if (!status || !['genehmigt', 'abgelehnt'].includes(status)) {
            return Response.json({ message: 'Status not a final response' });
        }
        if (old_data && old_data.status === status) return Response.json({ message: 'Status unchanged' });

        const employeeId = data.employee_id;
        if (!employeeId) return Response.json({ message: 'No employee_id' });

        const approved = status === 'genehmigt';
        const title = approved ? 'Urlaub genehmigt ✅' : 'Urlaub abgelehnt ❌';
        const dateFrom = data.start_date || '';
        const dateTo = data.end_date || '';
        const period = dateFrom ? `${dateFrom}${dateTo && dateTo !== dateFrom ? ` – ${dateTo}` : ''}` : '';
        const message = period
            ? `Dein Urlaubsantrag (${period}) wurde ${approved ? 'genehmigt' : 'abgelehnt'}.`
            : `Dein Urlaubsantrag wurde ${approved ? 'genehmigt' : 'abgelehnt'}.`;

        // In-App-Meldung + Push über den gemeinsamen Helfer (Duplikatsschutz 1 Min)
        const result = await pushPeople(base44, [employeeId], {
            title,
            message,
            route: '/MyArea?tab=urlaub',
            category: 'schicht',
            relatedId: data.id,
        });

        return Response.json({ success: true, ...result });
    } catch (error) {
        console.error('[onVacationResponse] Error:', error);
        return Response.json({ error: error.message }, { status: 500 });
    }
});