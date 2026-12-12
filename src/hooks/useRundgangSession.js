import { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { QK } from '@/lib/queryKeys';
import { STALE } from '@/lib/queryUtils';
import { usePermissions } from '@/components/auth/usePermissions';
import { getBusinessDay } from '@/lib/businessDay';

/**
 * Protokoll eines Rundgang-Geschäftstags (05:00–05:00).
 * Genau ein RundgangSession-Datensatz pro Geschäftstag: er wird beim Start des
 * Rundgangs angelegt und beim Abschluss auf is_completed=true gesetzt.
 *
 * Die Abfrage liest nur — angelegt wird über ensureSession(). So kann kein
 * zwischengespeicherter Lese-Wert (z. B. aus der Kellerliste) das Anlegen
 * verhindern.
 */
export function useRundgangSession(slotsTotal = 0) {
    const businessDay = getBusinessDay();
    const qc = useQueryClient();
    const { employeeId } = usePermissions();

    const { data: session, isLoading } = useQuery({
        queryKey: QK.rundgangSessionToday(businessDay),
        queryFn: async () => {
            const page = await base44.entities.RundgangSession.filter({ date: businessDay }, { limit: 1 });
            return page?.items?.[0] || null;
        },
        staleTime: STALE.FAST,
    });

    const sessionRef = useRef(null);
    const ensureRef = useRef(null);

    useEffect(() => { sessionRef.current = session || null; }, [session]);

    const invalidate = useCallback(() => {
        qc.invalidateQueries({ queryKey: QK.rundgangSessionToday(businessDay) });
        qc.invalidateQueries({ queryKey: QK.rundgangSessions(14) });
    }, [qc, businessDay]);

    // Session des Geschäftstags anlegen, falls sie fehlt — idempotent,
    // auch wenn mehrere Aufrufe gleichzeitig starten.
    const ensureSession = useCallback(async () => {
        if (sessionRef.current?.id) return sessionRef.current;
        if (ensureRef.current) return ensureRef.current;

        const promise = (async () => {
            const page = await base44.entities.RundgangSession.filter({ date: businessDay }, { limit: 1 });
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

    // Session beim Start des Rundgangs anlegen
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

    const countedRef = useRef(new Set());   // Slot-IDs, die heute schon gezählt wurden
    const statsRef = useRef(null);          // { changed, areas } — lokal fortgeschrieben

    useEffect(() => {
        if (!session) return;
        // Merkliste lebt in der Session selbst: nach Neuladen wird nicht doppelt gezählt.
        if (Array.isArray(session.counted_slots) && session.counted_slots.length) {
            countedRef.current = new Set(session.counted_slots);
        }
        if (!statsRef.current) {
            statsRef.current = {
                changed: session.slots_changed ?? 0,
                areas: session.areas_touched ?? [],
            };
        }
    }, [session]);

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
    // im notes-Feld der Session — damit hängt sie am Fach und am Tag und ist im
    // Tagesprotokoll wieder lesbar. Nie Pflicht, blockiert nie das Abschließen.
    const notesRef = useRef(null);          // Bemerkungen je assignment_id — lokal fortgeschrieben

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

    const completeSession = async () => {
        const current = await ensureSession();
        if (!current?.id) return;
        await base44.entities.RundgangSession.update(current.id, {
            is_completed: true,
            completed_at: new Date().toISOString(),
        });
        invalidate();
    };

    return { session, isLoading, recordSlotChange, completeSession, saveSlotNotes };
}