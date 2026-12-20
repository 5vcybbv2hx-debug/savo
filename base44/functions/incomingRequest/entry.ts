import { createClientFromRequest } from 'npm:@base44/sdk@0.8.6';
import { secrets } from 'base44:runtime';
import { pushToEmployee } from '../../shared/oneSignalNotify.ts';
import { pushNewReservationRequest } from '../../shared/reservationRequestNotify.ts';

/**
 * incomingRequest — öffentlicher Eingang für die Gästeseite (savo-lounge-club.de).
 *
 * POST-Body:
 *   { secret, type: "wusa" | "reservation", external_id, data: { ... } }
 *
 * Schutz: gemeinsames Secret SHARED_SECRET (timing-sicher verglichen, nie geloggt).
 * Ablauf: prüfen → Duplikat anhand external_id? → Datensatz anlegen → Push ans Team.
 * Ein fehlgeschlagener Push darf die Anfrage nie scheitern lassen (nur Log).
 */

const APP_URL = 'https://bar-shift-pro-fc3522b9.base44.app';

const CORS = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** Vergleich zweier Strings in konstanter Zeit (kein früher Abbruch). */
function safeEqual(a, b) {
    const enc = new TextEncoder();
    const x = enc.encode(String(a));
    const y = enc.encode(String(b));
    let diff = x.length ^ y.length;
    const len = Math.max(x.length, y.length);
    for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
    return diff === 0;
}

const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
const isTime = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const digitCount = (v) => String(v ?? '').replace(/\D/g, '').length;
const fmtDate = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(v || '');
};

function fail(message, status = 400) {
    return Response.json({ ok: false, error: message }, { status, headers: CORS });
}

/** Push an alle Team-Mitglieder. Fehler werden nur geloggt. */
async function notifyTeam(base44, title, content, route) {
    try {
        const usersRes = await base44.asServiceRole.entities.User.list();
        const users = (Array.isArray(usersRes) ? usersRes : (usersRes?.items || [])).filter((u) => u?.id);

        const empRes = await base44.asServiceRole.entities.Employee.filter({ is_active: true }).catch(() => []);
        const employees = Array.isArray(empRes) ? empRes : (empRes?.items || []);

        await Promise.allSettled(users.map(async (user) => {
            try {
                await base44.asServiceRole.integrations.Core.SendPushNotification({
                    user_id: user.id,
                    title,
                    content,
                    action_url: route,
                });
            } catch (error) {
                console.warn('incomingRequest: Push fehlgeschlagen', user.id, error?.message || error);
                // Rückfall auf den bestehenden OneSignal-Kanal (Employee-ID)
                const employee = employees.find((e) => (e.email || '').toLowerCase() === (user.email || '').toLowerCase());
                if (!employee?.id) return;
                try {
                    await pushToEmployee(String(employee.id), title, content, `${APP_URL}${route}`);
                } catch (fallbackError) {
                    console.warn('incomingRequest: OneSignal-Push fehlgeschlagen', user.id, fallbackError?.message || fallbackError);
                }
            }
        }));
    } catch (error) {
        console.warn('incomingRequest: Push-Versand abgebrochen', error?.message || error);
    }
}

export default async function (req) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    try {
        const base44 = createClientFromRequest(req);
        const body = await req.json().catch(() => null);
        if (!body || typeof body !== 'object') return fail('Ungültiger JSON-Body');

        // 1. Secret prüfen — Wert niemals loggen
        const expected = secrets.get('SHARED_SECRET');
        if (!expected) {
            console.error('incomingRequest: Secret SHARED_SECRET ist nicht gesetzt');
            return fail('Unauthorized', 401);
        }
        if (typeof body.secret !== 'string' || !safeEqual(body.secret, expected)) {
            return fail('Unauthorized', 401);
        }

        // 2. Rahmen prüfen
        const type = body.type;
        if (type !== 'wusa' && type !== 'reservation') return fail('type muss "wusa" oder "reservation" sein');

        const externalId = typeof body.external_id === 'string' ? body.external_id.trim() : '';
        if (!externalId) return fail('external_id fehlt');

        const data = body.data && typeof body.data === 'object' ? body.data : null;
        if (!data) return fail('data fehlt');

        const source = String(data.source ?? '').trim() || 'Gästeseite';

        // 3. Felder prüfen und Datensatz bauen
        let entityName;
        let record;
        let title;
        let content;
        let route;

        if (type === 'wusa') {
            const name = String(data.name ?? '').trim();
            if (!name) return fail('name fehlt');
            if (digitCount(data.phone) < 6) return fail('phone muss mindestens 6 Ziffern haben');
            const quantity = Number(data.quantity);
            if (!Number.isFinite(quantity) || quantity < 1) return fail('quantity muss eine Zahl ab 1 sein');
            if (!isDate(data.pickup_date)) return fail('pickup_date muss das Format YYYY-MM-DD haben');
            if (!isTime(data.pickup_time)) return fail('pickup_time muss das Format HH:MM haben');

            const label = String(data.label_text ?? '').trim();
            const removed = Array.isArray(data.removed_ingredients)
                ? data.removed_ingredients.map((s) => String(s).trim()).filter(Boolean)
                : [];

            entityName = 'WusaRequest';
            record = {
                name,
                phone: String(data.phone).trim(),
                quantity: Math.round(quantity),
                pickup_date: data.pickup_date,
                pickup_time: data.pickup_time,
                label_text: label,
                removed_ingredients: removed,
                source,
                external_id: externalId,
                status: 'neu',
            };
            title = 'Neue Wusa-Bestellung';
            content = `${name}: ${Math.round(quantity)} Portion(en), Abholung ${fmtDate(data.pickup_date)} um ${data.pickup_time}`;
            if (label) content += ` · Etikett: ${label}`;
            route = '/GaesteAnfragen?tab=wusa';
        } else {
            const name = String(data.name ?? '').trim();
            if (!name) return fail('name fehlt');
            if (digitCount(data.phone) < 6) return fail('phone muss mindestens 6 Ziffern haben');
            const partySize = Number(data.party_size);
            if (!Number.isFinite(partySize) || partySize < 1) return fail('party_size muss eine Zahl ab 1 sein');
            if (!isDate(data.reservation_date)) return fail('reservation_date muss das Format YYYY-MM-DD haben');
            if (!isTime(data.reservation_time)) return fail('reservation_time muss das Format HH:MM haben');

            const seating = String(data.seating ?? '').trim();
            if (seating && seating !== 'Raucher' && seating !== 'Nichtraucher') {
                return fail('seating muss "Raucher" oder "Nichtraucher" sein');
            }

            entityName = 'ReservationRequest';
            record = {
                name,
                party_size: Math.round(partySize),
                reservation_date: data.reservation_date,
                reservation_time: data.reservation_time,
                phone: String(data.phone).trim(),
                seating: seating || undefined,
                note: String(data.note ?? '').trim(),
                source,
                external_id: externalId,
                status: 'neu',
            };
            title = 'Neue Tischreservierung';
            content = `${name}: ${Math.round(partySize)} Person(en), ${fmtDate(data.reservation_date)} um ${data.reservation_time}`;
            if (seating) content += ` · ${seating}`;
            route = '/ReservationRequests';
        }

        // 4. Duplikat anhand external_id?
        const existingRes = await base44.asServiceRole.entities[entityName].filter({ external_id: externalId });
        const existing = Array.isArray(existingRes) ? existingRes : (existingRes?.items || []);
        if (existing.length > 0) {
            return Response.json({ ok: true, duplicate: true }, { headers: CORS });
        }

        // 5. Anlegen
        const created = await base44.asServiceRole.entities[entityName].create(record);

        // 6. Push: Wusa geht ans Team, Reservierungsanfragen nur an Pierre & Marco.
        //    Der Entity-Trigger (Workflow) ruft dieselbe Logik auf — pushPeople
        //    fasst beide Läufe über Titel + Bezug zu einem Push zusammen.
        if (type === 'reservation') {
            await pushNewReservationRequest(base44, { ...record, id: created?.id ?? '' });
        } else {
            await notifyTeam(base44, title, content, route);
        }

        return Response.json({ ok: true, id: created?.id ?? '' }, { headers: CORS });
    } catch (error) {
        console.error('incomingRequest error:', error?.message || error);
        return Response.json({ ok: false, error: 'Interner Fehler' }, { status: 500, headers: CORS });
    }
}