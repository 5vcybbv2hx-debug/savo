/**
 * frictionLog.js — schlankes Reibungs-Log.
 *
 * Ziel: erkennen, welche Abläufe zu viele Klicks, zu lange dauern oder
 * abgebrochen werden. Kein Audit-Log: keine Eingabewerte, keine Freitexte,
 * keine Namen, keine Personen-IDs — nur Ablauf, Rolle, Dauer, Klicks, Ausgang.
 *
 * Alles fire-and-forget: nichts wird im UI-Pfad awaited, Schreibfehler werden
 * geschluckt. Ohne eingeloggten Nutzer wird nichts geschrieben.
 */
import { useEffect, useMemo, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { loadPermissions } from '@/components/auth/permissionsCache';

// Nur diese drei Rollen werden gespeichert (Vollzeit zählt als Barkeeper).
const ROLE_LABEL = { Manager: 'Manager', Barkeeper: 'Barkeeper', Vollzeit: 'Barkeeper' };

function currentRoute() {
    if (typeof window === 'undefined') return '';
    return window.location.pathname || '';
}

async function resolveRole() {
    const perm = await loadPermissions(); // wirft, wenn niemand eingeloggt ist
    if (!perm) return null;
    if (perm.isManager || perm.isAdmin) return 'Manager';
    return ROLE_LABEL[perm.employeeRole] || 'Aushilfe';
}

function writeEvent(payload) {
    resolveRole()
        .then((role) => {
            if (!role) return null; // nicht eingeloggt → nichts loggen
            return base44.entities.FrictionEvent.create({
                flow: payload.flow,
                route: payload.route,
                role,
                duration_ms: payload.duration_ms,
                clicks: payload.clicks,
                outcome: payload.outcome,
                ...(payload.error_kind ? { error_kind: payload.error_kind } : {}),
            });
        })
        .catch(() => {}); // still — Loggen darf nie stören
}

/**
 * Startet einen Ablauf und gibt ein Handle zurück.
 * Genau ein Ereignis pro Ablauf: finish / error / abandon schreiben je einmal.
 */
export function startFlow(flow, route) {
    const startedAt = Date.now();
    const startedRoute = route || currentRoute();
    let clicks = 0;
    let settled = false;

    const write = (outcome, errorKind) => {
        if (settled) return;
        settled = true;
        writeEvent({
            flow,
            route: startedRoute,
            duration_ms: Math.max(0, Date.now() - startedAt),
            clicks,
            outcome,
            error_kind: errorKind,
        });
    };

    return {
        startedAt,
        click() {
            if (!settled) clicks += 1;
        },
        finish(outcome = 'done') {
            write(outcome);
        },
        error(kind = 'unknown') {
            write('error', String(kind || 'unknown'));
        },
        abandon() {
            write('abandoned');
        },
        // verwirft den Ablauf ohne Ereignis (Doppel-Mount im Dev-Modus)
        cancel() {
            settled = true;
        },
    };
}

/**
 * Hook-Variante: startet beim Mounten, schreibt "abandoned", wenn die Seite
 * ohne finish() verlassen wird. `enabled: false` startet nichts.
 */
export function useFrictionFlow(flow, { enabled = true } = {}) {
    const ref = useRef(null);

    useEffect(() => {
        if (!enabled) return undefined;
        const handle = startFlow(flow);
        ref.current = handle;
        return () => {
            // Doppel-Mount (Dev) sofort wieder ab: kein echtes Verlassen
            if (Date.now() - handle.startedAt < 50) handle.cancel();
            else handle.abandon();
            ref.current = null;
        };
    }, [flow, enabled]);

    return useMemo(() => ({
        click: () => ref.current?.click(),
        finish: (outcome = 'done') => ref.current?.finish(outcome),
        error: (kind = 'unknown') => ref.current?.error(kind),
    }), []);
}