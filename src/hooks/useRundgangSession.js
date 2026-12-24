import { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { QK } from '@/lib/queryKeys';
import { STALE } from '@/lib/queryUtils';
import { usePermissions } from '@/components/auth/usePermissions';
import { getBusinessDay } from '@/lib/businessDay';

/**
 * Protokoll eines Rundgang-Geschäftstags (05:00–05:00).
 *
 * Pro Tag sind mehrere Runden möglich: jede Runde ist ein eigener
 * RundgangSession-Datensatz. Abgeschlossene Runden bleiben als Historie stehen —
 * es wird nie etwas gelöscht.
 *
 * Die laufende Runde ist die OFFENE Sitzung des Tages (is_completed = false).
 * Gibt es keine offene, wird eine neue angelegt (gleiches Schema, started_at neu).
 *
 * Die Abfrage liest nur — angelegt wird über ensureSession(). So kann kein
 * zwischengespeicherter Lese-Wert (z. B. aus der Kellerliste) das Anlegen
 * verhindern.
 */
export function useRundgangSession(slotsTotal = 0) {
    const businessDay = getBusinessDay();
    const qc = useQueryClient();
    const { employeeId } = usePermissions();

    const { data, isLoading } = useQuery({
        queryKey: QK.rundgangSessionToday(businessDay),
        queryFn: async () => {
            const page = await base44.entities.RundgangSession.filter(
                { date: businessDay },
                { sort: 'started_at', limit: 100 }
            );
            const all = page?.items || [];
            // Laufende Runde = jüngste noch offene Sitzung des Tages
            const open = [...all].reverse().find(s => s.is_completed !== true) || null;
            return { all, open };
        },
        staleTime: STALE.FAST,
    });

    const rounds = data?.all || [];
    const session = data?.open || null;

    // Laufende Runde als Nummer (1 = erste Runde des Tages)
    const openIndex = session ? rounds.findIndex(s => s.id === session.id) : -1;
    const roundNumber = openIndex >= 0 ? openIndex + 1 : rounds.length + 1;

    // Abgeschlossene Runden des Tages (Historie) — für die dezente Kopfzeile
    const completedRounds = rounds
        .map((s, i) => ({ id: s.id, round: i + 1, completed_at: s.completed_at || null, is_completed: s.is_completed === true }))
        .filter(s => s.is_completed);
    const lastCompletedRound = completedRounds.length ? completedRounds[completedRounds.length - 1] : null;

    const sessionRef = useRef(null);
    const ensureRef = useRef(null);

    useEffect(() => { sessionRef.current = session || null; }, [session]);

    const invalidate = useCallback(() => {
        qc.invalidateQueries({ queryKey: QK.rundgangSessionToday(businessDay) });
        qc.invalidateQueries({ queryKey: QK.rundgangSessions(14) });
    }, [qc, businessDay]);

    // Offene Sitzung des Tages holen — fehlt sie, eine neue Runde anlegen.
    // Idempotent, auch wenn mehrere Aufrufe gleichzeitig starten.
    const ensureSession = useCallback(async () => {
        if (sessionRef.current?.id) return sessionRef.current;
        if (ensureRef.current) return ensureRef.current;

        const promise = (async () => {
            const page = await base44.entities.RundgangSession.filter(
                { date: businessDay, is_completed: false },
                { sort: '-started_at', limit: 1 }
            );
            const existing = page?.items?.[0];
            if (existing) {
                sessionRef.current = existing;
                return existing;
            }
            const user = await base44.auth.me().catch(() => null);
            const created = await base44.entities.RundgangSession.create({
                date: businessDay,
                started_by_name: user?.full_name || user?.email || 'Unbekannt',
                started_by_email: user?.email || '',
                employee_id: employeeId || '',
                started_at: new Date().toISOString(),
                completed_at: null,
                is_completed: false,
                slots_total: slotsTotal,
                slots_changed: 0,
                areas_touched: [],
                counted_slots: [],
                notes: '',
            });
            sessionRef.current = created;
            invalidate();
            return created;
        })();

        ensureRef.current = promise;
        try {
            return await promise;
        } finally {
            ensureRef.current = null;
        }
    }, [businessDay, employeeId, slotsTotal, invalidate]);

    // Laufende Runde beim Start des Rundgangs sicherstellen
    useEffect(() => { ensureSession().catch(() => {}); }, [ensureSession]);

    // Fächer-Anzahl nachziehen, sobald die Lagerstruktur geladen ist
    useEffect(() => {
        const id = session?.id;
        if (!id || slotsTotal <= 0) return;
        if ((session.slots_total ?? 0) === slotsTotal) return;
        base44.entities.RundgangSession.update(id, { slots_total: slotsTotal })
            .then(invalidate)
            .catch(() => {});
    }, [session?.id, session?.slots_total, slotsTotal, invalidate]);

    const countedRef = useRef(new Set());   // Slot-IDs, die in dieser Runde gezählt wurden
    const statsRef = useRef(null);          // { changed, areas } — lokal fortgeschrieben
    const notesRef = useRef(null);          // Bemerkungen je assignment_id — lokal fortgeschrieben
    const sessionIdRef = useRef(null);

    // Beim Wechsel der Runde alle lokalen Merklisten auf die neue Sitzung setzen —
    // sonst würde die alte Runde die neue Runde "vorbelegen".
    useEffect(() => {
        const id = session?.id || null;
        if (sessionIdRef.current === id) return;
        sessionIdRef.current = id;
        countedRef.current = new Set(Array.isArray(session?.counted_slots) ? session.counted_slots : []);
        statsRef.current = session
            ? { changed: session.slots_changed ?? 0, areas: session.areas_touched ?? [] }
            : null;
        notesRef.current = null;
    }, [session?.id]);

    const recordSlotChange = async (slotId, areaName) => {
        if (!slotId || countedRef.current.has(slotId)) return;

        // Protokoll ist additiv — ein Fehler hier darf das Speichern der IST-Menge nie blockieren
        try {
            const current = await ensureSession();
            if (!current?.id) return;

            countedRef.current.add(slotId);
            const counted = Array.from(countedRef.current);
            const stats = statsRef.current || { changed: 0, areas: [] };
            if (areaName && !stats.areas.includes(areaName)) stats.areas = [...stats.areas, areaName];
            // Zähler wird aus der Liste abgeleitet, nicht hochaddiert.
            stats.changed = counted.length;
            statsRef.current = stats;

            await base44.entities.RundgangSession.update(current.id, {
                counted_slots: counted,
                slots_changed: counted.length,
                areas_touched: stats.areas,
            });
            invalidate();
        } catch {}
    };

    // Optionale Bemerkung je Fach (Schlüssel = assignment_id). Sie liegt als JSON
    // im notes-Feld der Sitzung — damit hängt sie am Fach und an der Runde und ist
    // im Tagesprotokoll wieder lesbar. Nie Pflicht, blockiert nie das Abschließen.
    const saveSlotNotes = async (assignmentIds = [], note = '') => {
        if (!assignmentIds.length) return;
        try {
            const current = await ensureSession();
            if (!current?.id) return;

            let map = notesRef.current;
            if (map === null) {
                try { map = current.notes ? JSON.parse(current.notes) : {}; } catch { map = {}; }
            }

            assignmentIds.forEach(id => {
                if (note) map[id] = note;
                else delete map[id];
            });
            notesRef.current = map;

            const serialized = Object.keys(map).length ? JSON.stringify(map) : '';
            sessionRef.current = { ...(sessionRef.current || {}), notes: serialized };
            await base44.entities.RundgangSession.update(current.id, { notes: serialized });
            invalidate();
        } catch {}
    };

    // Runde abschließen: offene Sitzung auf is_completed setzen und danach
    // sofort eine neue Runde anlegen, damit der Kopf wieder "Rundgang abschließen"
    // anbietet und die nächste Runde mit 0/… startet.
    const completeSession = async () => {
        const current = await ensureSession();
        if (!current?.id) return;
        await base44.entities.RundgangSession.update(current.id, {
            is_completed: true,
            completed_at: new Date().toISOString(),
        });

        sessionRef.current = null;
        sessionIdRef.current = null;
        countedRef.current = new Set();
        statsRef.current = null;
        notesRef.current = null;

        invalidate();
        await ensureSession().catch(() => {});
    };

    return {
        session,
        roundNumber,
        lastCompletedRound,
        isLoading,
        recordSlotChange,
        completeSession,
        saveSlotNotes,
    };
}