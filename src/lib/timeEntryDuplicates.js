// Dubletten-Erkennung für Zeiteinträge.
// Vergleicht Zeiten als Minuten seit Mitternacht; Einträge mit Start = Ende werden ignoriert.

const toMinutes = (value) => {
    if (!value) return null;
    const [h, m] = String(value).split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
};

// Zeitspanne in Minuten; end < start = Nachtschicht. null = unbrauchbar / Start = Ende.
export const spanOf = (entry) => {
    const start = toMinutes(entry?.start_time);
    const end = toMinutes(entry?.end_time);
    if (start === null || end === null) return null;
    if (end === start) return null;
    return { start, end: end < start ? end + 24 * 60 : end };
};

const formatHours = (minutes) => `${(minutes / 60).toFixed(2).replace('.', ',')} h`;

// "17:38–23:51 (6,22 h)"
export const formatSpan = (entry) => {
    const span = spanOf(entry);
    if (!span) return `${entry?.start_time || '—'}–${entry?.end_time || '—'}`;
    return `${entry.start_time}–${entry.end_time} (${formatHours(span.end - span.start)})`;
};

const personKey = (e) => e?.employee_id || e?.employee_name || '—';

const isZeroLength = (e) => !!e?.start_time && e.start_time === e.end_time;

export const describeDuplicate = (reason, other) => {
    if (reason === 'same_times') return `gleiche Start- und Endzeit wie ${formatSpan(other)}`;
    if (reason === 'same_source') return `gleicher Stempel-Vorgang wie ${formatSpan(other)}`;
    return `überschneidet sich mit ${formatSpan(other)}`;
};

export const conflictTitle = (conflict) => {
    if (conflict.reason === 'same_times') return `Gleiche Zeit wie vorhandener Eintrag ${formatSpan(conflict.other)}`;
    if (conflict.reason === 'same_source') return `Gleicher Stempel-Vorgang wie vorhandener Eintrag ${formatSpan(conflict.other)}`;
    return `Überschneidung mit vorhandenem Eintrag ${formatSpan(conflict.other)}`;
};

/**
 * Prüft eine Liste von Einträgen auf Dubletten.
 * Markiert immer BEIDE Einträge einer Paarung.
 * @returns {{ byEntry: Record<string, Array<{reason: string, other: object}>>, pairCount: number }}
 */
export const findDuplicates = (entries = []) => {
    const byEntry = {};
    let pairCount = 0;

    const link = (a, b, reason) => {
        (byEntry[a.id] = byEntry[a.id] || []).push({ reason, other: b });
        (byEntry[b.id] = byEntry[b.id] || []).push({ reason, other: a });
        pairCount += 1;
    };

    // Einträge mit Start = Ende werden komplett ignoriert
    const valid = entries.filter(e => e && e.id && !isZeroLength(e));

    // 1) Gleiche Person, gleicher Tag: identische Zeiten oder Überschneidung
    const byPersonDay = {};
    valid.forEach(e => {
        const key = `${personKey(e)}|${e.date || '—'}`;
        (byPersonDay[key] = byPersonDay[key] || []).push(e);
    });

    Object.values(byPersonDay).forEach(list => {
        for (let i = 0; i < list.length; i += 1) {
            for (let j = i + 1; j < list.length; j += 1) {
                const a = list[i];
                const b = list[j];
                const sameTimes = a.start_time && b.start_time
                    && a.start_time === b.start_time
                    && a.end_time === b.end_time;
                if (sameTimes) {
                    link(a, b, 'same_times');
                    continue;
                }
                const spanA = spanOf(a);
                const spanB = spanOf(b);
                if (spanA && spanB && spanA.start < spanB.end && spanB.start < spanA.end) {
                    link(a, b, 'overlap');
                }
            }
        }
    });

    // 2) Identischer Stempel-Vorgang (source_clock_entry_id)
    const bySource = {};
    valid.forEach(e => {
        if (!e.source_clock_entry_id) return;
        (bySource[e.source_clock_entry_id] = bySource[e.source_clock_entry_id] || []).push(e);
    });
    Object.values(bySource).forEach(list => {
        if (list.length < 2) return;
        for (let i = 1; i < list.length; i += 1) {
            // schon als Paar erfasst? dann nicht doppelt zählen
            const already = (byEntry[list[0].id] || []).some(c => c.other.id === list[i].id);
            if (!already) link(list[0], list[i], 'same_source');
        }
    });

    return { byEntry, pairCount };
};

/**
 * Prüft einen Eintrag VOR dem Speichern gegen vorhandene Einträge.
 * @returns {Array<{reason: 'overlap'|'same_times'|'same_source', other: object}>}
 */
export const findSaveConflicts = (draft, entries = [], excludeId = null) => {
    const conflicts = [];
    if (isZeroLength(draft)) return conflicts;
    const span = spanOf(draft);

    entries.forEach(other => {
        if (!other || !other.id || other.id === excludeId) return;

        if (draft.source_clock_entry_id && other.source_clock_entry_id === draft.source_clock_entry_id) {
            conflicts.push({ reason: 'same_source', other });
            return;
        }

        if (personKey(draft) !== personKey(other)) return;
        if (!draft.date || draft.date !== other.date) return;

        if (draft.start_time && draft.end_time
            && draft.start_time === other.start_time
            && draft.end_time === other.end_time) {
            conflicts.push({ reason: 'same_times', other });
            return;
        }

        const otherSpan = spanOf(other);
        if (span && otherSpan && span.start < otherSpan.end && otherSpan.start < span.end) {
            conflicts.push({ reason: 'overlap', other });
        }
    });

    return conflicts;
};

// Nur Überschneidungen dürfen Manager erzwingen — gleiche Zeiten und gleicher
// Stempel-Vorgang bleiben für alle blockiert.
export const isHardBlock = (conflicts = []) => conflicts.some(c => c.reason !== 'overlap');