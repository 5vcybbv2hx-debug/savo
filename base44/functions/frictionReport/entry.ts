import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Aufbewahrung: 30 Tage. Ältere Ereignisse werden beim Öffnen der Auswertung
// still entfernt — kein eigener Cleanup-Job nötig.
const RETENTION_DAYS = 30;
const MAX_EVENTS = 2000;

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Nur Manager (oder Plattform-Admin) sehen die Auswertung.
    let isManager = user.role === 'admin';
    if (!isManager && user.email) {
      const employees = await base44.asServiceRole.entities.Employee.filter({
        email: String(user.email).toLowerCase().trim(),
      });
      isManager = employees.some((e) => e.role === 'Manager' && e.is_active !== false);
    }
    if (!isManager) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const days = [7, 30].includes(Number(body?.days)) ? Number(body.days) : 7;

    // Aufbewahrung: alles älter als 30 Tage entfernen (still).
    const retentionCutoff = new Date(Date.now() - RETENTION_DAYS * 86400000).toISOString();
    await base44.asServiceRole.entities.FrictionEvent.deleteMany({
      created_date: { $lt: retentionCutoff },
    }).catch(() => {});

    const since = new Date(Date.now() - days * 86400000).toISOString();
    const page = await base44.asServiceRole.entities.FrictionEvent.filter(
      { created_date: { $gte: since } },
      { sort: '-created_date', limit: MAX_EVENTS },
    );

    // Nur die Auswertungsfelder — keine IDs, keine Namen, keine Routen-Details.
    const events = (page?.items || []).map((event) => ({
      flow: event.flow,
      outcome: event.outcome,
      role: event.role ?? null,
      duration_ms: event.duration_ms ?? 0,
      clicks: event.clicks ?? 0,
      error_kind: event.error_kind ?? null,
    }));

    return Response.json({ events, days });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}