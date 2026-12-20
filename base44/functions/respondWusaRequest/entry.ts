/**
 * respondWusaRequest — Wusa-Bestellung übernehmen oder ablehnen.
 *
 * Aufruf aus der App (nur Manager/Admin):
 *   { request_id, action: "accept" | "reject" }
 *
 * accept: legt genau eine WusaOrder an (gleiche Angaben, Status "offen"),
 *         übernimmt die external_id und setzt die Anfrage auf "uebernommen".
 *         Existiert bereits eine WusaOrder mit derselben external_id, wird
 *         keine zweite erzeugt.
 * reject: setzt nur den Status auf "abgelehnt".
 *
 * Fehler kommen als Klartext zurück, damit die App sie anzeigt.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getCaller, isManagerOrAdmin } from '../../shared/functionGuard.ts';

const ALL_INGREDIENTS = ['Wurst', 'Käse', 'Schwarzwurst', 'Paprika', 'Gurke', 'Zwiebel'];

const json = (body: any, status = 200) => Response.json(body, { status });

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const user = await getCaller(base44);
        if (!user) return json({ ok: false, error: 'Nicht angemeldet' }, 401);
        if (!(await isManagerOrAdmin(base44))) {
            return json({ ok: false, error: 'Nur für Manager und Admins' }, 403);
        }

        const body = await req.json().catch(() => ({}));
        const requestId = String(body?.request_id || '').trim();
        const action = body?.action;
        if (!requestId) return json({ ok: false, error: 'request_id fehlt' }, 400);
        if (action !== 'accept' && action !== 'reject') {
            return json({ ok: false, error: 'action muss "accept" oder "reject" sein' }, 400);
        }

        const request = await base44.asServiceRole.entities.WusaRequest.get(requestId)
            .catch(() => null);
        if (!request) return json({ ok: false, error: 'Anfrage nicht gefunden' }, 404);

        // ── Ablehnen ────────────────────────────────────────────────────────
        if (action === 'reject') {
            if (request.status === 'abgelehnt') {
                return json({ ok: true, duplicate: true, status: 'abgelehnt' });
            }
            if (request.status === 'uebernommen') {
                return json({ ok: false, error: 'Bestellung ist bereits übernommen' }, 409);
            }
            await base44.asServiceRole.entities.WusaRequest.update(request.id, { status: 'abgelehnt' });
            return json({ ok: true, status: 'abgelehnt' });
        }

        // ── Übernehmen ──────────────────────────────────────────────────────
        const externalId = String(request.external_id || '').trim();

        if (externalId) {
            const existingRes = await base44.asServiceRole.entities.WusaOrder.filter({ external_id: externalId });
            const existing = Array.isArray(existingRes) ? existingRes : (existingRes?.items || []);
            if (existing.length > 0) {
                if (request.status !== 'uebernommen') {
                    await base44.asServiceRole.entities.WusaRequest.update(request.id, { status: 'uebernommen' });
                }
                return json({ ok: true, duplicate: true, order_id: existing[0].id });
            }
        }

        if (request.status === 'uebernommen') {
            return json({ ok: true, duplicate: true, order_id: '' });
        }
        if (request.status === 'abgelehnt') {
            return json({ ok: false, error: 'Bestellung ist bereits abgelehnt' }, 409);
        }

        const removed = Array.isArray(request.removed_ingredients)
            ? request.removed_ingredients.map((s: any) => String(s).trim()).filter(Boolean)
            : [];
        const remaining = ALL_INGREDIENTS.filter((ing) => !removed.includes(ing));

        const order = {
            customer_name: String(request.name || '').trim(),
            phone: request.phone || null,
            size: 'gross',
            quantity: Number(request.quantity) || 1,
            ingredients: removed.length === 0 ? 'Alles' : remaining.join(','),
            salad_name: request.label_text || null,
            pickup_type: 'abholung',
            pickup_time: request.pickup_time || null,
            status: 'offen',
            order_date: request.pickup_date,
            source: 'online',
            notes: removed.length > 0 ? `ohne ${removed.join(', ')}` : null,
            created_by_name: 'Gästeseite',
            is_active: true,
            external_id: externalId || null,
        };

        const created = await base44.asServiceRole.entities.WusaOrder.create(order);
        await base44.asServiceRole.entities.WusaRequest.update(request.id, { status: 'uebernommen' });

        return json({ ok: true, status: 'uebernommen', order_id: created?.id || '' });
    } catch (error: any) {
        console.error('respondWusaRequest error:', error?.message || error);
        return json({ ok: false, error: error?.message || 'Interner Fehler' }, 500);
    }
});