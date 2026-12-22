import { createClientFromRequest } from 'npm:@base44/sdk@0.8.6';

const ALLOWED_ORIGIN = 'https://bar-shift-pro-fc3522b9.base44.app';

const CORS = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

Deno.serve(async (req) => {
  const ONESIGNAL_APP_ID = '664fda20-f8c7-411a-928f-217c855bb2bb';
  const ONESIGNAL_REST_KEY = Deno.env.get('ONESIGNAL_REST_API_KEY_2');

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: CORS });
  }

  if (!ONESIGNAL_REST_KEY) {
    return Response.json({ error: 'OneSignal REST Key nicht konfiguriert' }, { status: 500, headers: CORS });
  }

  // SECURITY: nur angemeldete Nutzer dürfen Push-Nachrichten auslösen.
  const base44 = createClientFromRequest(req);
  let user = null;
  try { user = await base44.auth.me(); } catch { user = null; }
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401, headers: CORS });

  let body;
  try { body = await req.json(); } catch { return Response.json({ error: 'Ungültiger JSON Body' }, { status: 400, headers: CORS }); }

  const { title, message, target_role, external_user_id, url } = body;
  if (!title || !message) return Response.json({ error: 'title und message Pflicht' }, { status: 400, headers: CORS });

  // Absenderrolle serverseitig bestimmen — nie aus dem Request übernehmen.
  const emps = await base44.asServiceRole.entities.Employee.filter({ email: user.email });
  const emp = emps?.[0] || null;
  const isManager = user.role === 'admin' || ['Manager', 'Admin'].includes(emp?.role);

  // Empfänger ist Pflicht: kein Sammel-Versand an alle Geräte mehr.
  if (!external_user_id && !target_role) {
    return Response.json({ error: 'Empfänger fehlt (external_user_id oder target_role)' }, { status: 400, headers: CORS });
  }

  // Rollen-Broadcast und fremde Empfänger nur für Manager/Admins.
  if (!isManager && (target_role || String(external_user_id) !== String(emp?.id || ''))) {
    return Response.json({ error: 'Forbidden' }, { status: 403, headers: CORS });
  }

  // Deep-Link: `url` absolut (OneSignal öffnet es beim Klick) und
  // `data.route` als reine App-Route (Router-Navigation im offenen Fenster).
  const rawTarget = typeof url === 'string' && url.trim() ? url.trim() : '/';
  const absoluteUrl = rawTarget.startsWith('http')
    ? rawTarget
    : `${ALLOWED_ORIGIN}${rawTarget.startsWith('/') ? '' : '/'}${rawTarget}`;
  let route = '/';
  try {
    const parsed = new URL(absoluteUrl);
    route = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    route = rawTarget;
  }

  const payload = {
    app_id: ONESIGNAL_APP_ID,
    headings: { de: title, en: title },
    contents: { de: message, en: message },
    // Nur `url` setzen — OneSignal weist web_url zusammen mit url ab.
    url: absoluteUrl,
    data: { route, url: absoluteUrl },
  };

  if (external_user_id) {
    payload.include_aliases = { external_id: [String(external_user_id)] };
    payload.target_channel = 'push';
  } else {
    payload.filters = [{ field: 'tag', key: 'role', relation: '=', value: target_role }];
  }

  const response = await fetch('https://onesignal.com/api/v1/notifications', {
    method: 'POST',
    headers: { 'Authorization': `Basic ${ONESIGNAL_REST_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const result = await response.json();
  if (!response.ok) return Response.json({ error: result.errors }, { status: 500, headers: CORS });
  return Response.json({ success: true, notification_id: result.id, recipients: result.recipients }, { headers: CORS });
});