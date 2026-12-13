import { createClientFromRequest } from 'npm:@base44/sdk@0.8.6';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      },
    });
  }

  try {
    const base44 = createClientFromRequest(req);

    // SECURITY: Lagerplatzdaten nur für angemeldete Mitarbeiter.
    let user = null;
    try { user = await base44.auth.me(); } catch { user = null; }
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(req.url);
    let slotId = url.searchParams.get('slotId');
    if (!slotId && req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      slotId = body?.slotId || null;
    }

    if (!slotId) {
      return Response.json({ error: 'slotId fehlt' }, { status: 400 });
    }

    // Fetch slot + assignments in parallel — service role bypasses auth
    const [slots, assignments] = await Promise.all([
      base44.asServiceRole.entities.StorageSlot.filter({ id: slotId }),
      base44.asServiceRole.entities.StorageAssignment.filter({
        storage_slot_id: slotId,
        is_active: true,
      }),
    ]);

    if (!slots || slots.length === 0) {
      return Response.json({ error: 'Lagerplatz nicht gefunden' }, { status: 404 });
    }

    return Response.json(
      { slot: slots[0], assignments: assignments || [] },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return Response.json({ error: 'Serverfehler', detail: String(err) }, { status: 500 });
  }
});