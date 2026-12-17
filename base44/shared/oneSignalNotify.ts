/**
 * oneSignalNotify — zentraler OneSignal-Versand für alle Backend-Funktionen.
 *
 * Lebt in shared/, weil Funktionen keine Dateien aus anderen Funktionen
 * importieren dürfen. `functions/lib/oneSignalNotify/entry.ts` re-exportiert
 * diesen Helfer, damit bestehende Aufrufer unverändert bleiben.
 *
 * Deep-Links: `url` geht als Klick-Ziel mit und zusätzlich als `data.route`,
 * damit die App im Vordergrund per Router navigieren kann.
 */

const ONESIGNAL_APP_ID = '664fda20-f8c7-411a-928f-217c855bb2bb';

function targetFields(url?: string) {
    if (!url) return {};
    return { url, data: { route: url } };
}

async function sendOneSignal(payload: Record<string, unknown>) {
    const apiKey = Deno.env.get('ONESIGNAL_REST_API_KEY_2');
    if (!apiKey) throw new Error('OneSignal API-Key fehlt (ONESIGNAL_REST_API_KEY_2)');
    const res = await fetch('https://onesignal.com/api/v1/notifications', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Key ${apiKey}`,
        },
        body: JSON.stringify({ app_id: ONESIGNAL_APP_ID, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`OneSignal API error: ${JSON.stringify(data)}`);
    return data;
}

export async function pushToEmployee(employeeId: string, title: string, message: string, url?: string) {
    if (!employeeId) return;
    return sendOneSignal({
        include_aliases: { external_id: [String(employeeId)] },
        target_channel: 'push',
        headings: { en: title, de: title },
        contents: { en: message, de: message },
        ...targetFields(url),
    });
}

export async function pushToEmployees(employeeIds: (string | number)[], title: string, message: string, url?: string) {
    if (!employeeIds || employeeIds.length === 0) return;
    return sendOneSignal({
        include_aliases: { external_id: employeeIds.map(String) },
        target_channel: 'push',
        headings: { en: title, de: title },
        contents: { en: message, de: message },
        ...targetFields(url),
    });
}

export async function pushBroadcast(title: string, message: string, url?: string) {
    return sendOneSignal({
        included_segments: ['All'],
        headings: { en: title, de: title },
        contents: { en: message, de: message },
        ...targetFields(url),
    });
}