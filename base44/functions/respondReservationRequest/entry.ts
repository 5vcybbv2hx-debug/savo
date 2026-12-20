/**
 * respondReservationRequest — Anfrage bestätigen oder ablehnen.
 *
 * Aufruf aus der App (nur Manager/Admin):
 *   { request_id, action: "confirm" | "reject" }
 *
 * confirm: legt genau eine Reservation an (Felder der Anfrage, Status
 *          "bestätigt", Datum/Uhrzeit wie angefragt) und übernimmt die
 *          external_id. Existiert bereits eine Reservation mit derselben
 *          external_id, wird keine zweite erzeugt.
 * reject:  setzt nur den Status, keine Reservation.
 *
 * Beide Wege schreiben je eine Notification für Pierre und Marco.
 * Fehler werden als Klartext zurückgegeben, damit die App sie anzeigt.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getCaller, isManagerOrAdmin } from '../../shared/functionGuard.ts';
import { pushReservationDecision } from '../../shared/reservationRequestNotify.ts';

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
        if (action !== 'confirm' && action !== 'reject') {
            return json({ ok: false, error: 'action muss "confirm" oder "reject" sein' }, 400);
        }

        const request = await base44.asServiceRole.entities.ReservationRequest.get(requestId)
            .catch(() => null);
        if (!request) return json({ ok: false, error: 'Anfrage nicht gefunden' }, 404);

        // ── Ablehnen ────────────────────────────────────────────────────────
        if (action === 'reject') {
            if (request.status === 'abgelehnt') {
                return json({ ok: true, duplicate: true, status: 'abgelehnt' });
            }
            if (request.status === 'bestaetigt') {
                return json({ ok: false, error: 'Anfrage ist bereits bestätigt' }, 409);
            }
            await base44.asServiceRole.entities.ReservationRequest.update(request.id, { status: 'abgelehnt' });
            const notified = await pushReservationDecision(base44, request, 'reject');
            return json({ ok: true, status: 'abgelehnt', notified });
        }

        // ── Bestätigen ──────────────────────────────────────────────────────
        const externalId = String(request.external_id || '').trim();

        if (externalId) {
            const existingRes = await base44.asServiceRole.entities.Reservation.filter({ external_id: externalId });
            const existing = Array.isArray(existingRes) ? existingRes : (existingRes?.items || []);
            if (existing.length > 0) {
                if (request.status !== 'bestaetigt') {
                    await base44.asServiceRole.entities.ReservationRequest.update(request.id, { status: 'bestaetigt' });
                }
                return json({ ok: true, duplicate: true, reservation_id: existing[0].id });
            }
        }

        if (request.status === 'bestaetigt') {
            return json({ ok: true, duplicate: true, reservation_id: '' });
        }
        if (request.status === 'abgelehnt') {
            return json({ ok: false, error: 'Anfrage ist bereits abgelehnt' }, 409);
        }

        const notes = [String(request.note || '').trim(), request.seating ? `Bereich: ${request.seating}` : '']
            .filter(Boolean)
            .join(' · ');

        const reservation = await base44.asServiceRole.entities.Reservation.create({
            customer_name: request.name,
            phone: request.phone || '',
            date: request.reservation_date,
            time: request.reservation_time,
            guests: Number(request.party_size) || 1,
            notes,
            status: 'bestätigt',
            created_by_name: user.full_name || 'Gästeseite',
            external_id: externalId,
        });

        await base44.asServiceRole.entities.ReservationRequest.update(request.id, { status: 'bestaetigt' });

        const notified = await pushReservationDecision(base44, request, 'confirm');
        return json({ ok: true, reservation_id: reservation?.id || '', notified });
    } catch (error: any) {
        console.error('respondReservationRequest error:', error?.message || error);
        return json({ ok: false, error: 'Interner Fehler beim Speichern' }, 500);
    }
});