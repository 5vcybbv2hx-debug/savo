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

/** Feste App-Adresse — nie window.location.origin, nie eine fremde Domain. */
export const APP_URL = 'https://bar-shift-pro-fc3522b9.base44.app';

/**
 * Klick-Ziel für eine Push-Nachricht: `url` immer absolut (OneSignal öffnet es)
 * und `data.route` als reine App-Route (Router-Navigation im offenen Fenster).
 * Beides ist immer gesetzt — fehlt ein Ziel, zeigt der Klick auf die Startseite.
 */
function targetFields(url?: string) {
    const raw = typeof url === 'string' && url.trim() ? url.trim() : '/';
    const absolute = raw.startsWith('http') ? raw : `${APP_URL}${raw.startsWith('/') ? '' : '/'}${raw}`;
    let route = '/';
    try {
        const parsed = new URL(absolute);
        route = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
        route = raw;
    }
    // Nur `url` setzen — OneSignal weist web_url zusammen mit url ab.
    return { url: absolute, data: { route, url: absolute } };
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