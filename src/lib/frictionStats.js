/**
 * frictionStats.js — reine Rechenlogik fürs Reibungs-Log.
 * Kein Personenbezug: nur Ablauf-Kennzahlen.
 */

export const FLOW_LABELS = {
    tagesabschluss: 'Tagesabschluss',
    rundgang: 'Rundgang (Keller)',
    gutschein_einloesen: 'Gutschein einlösen',
    schichttausch: 'Schichttausch',
    stempeluhr: 'Stempeluhr',
};

export const flowLabel = (flow) => FLOW_LABELS[flow] || flow;

function median(values) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2
        ? sorted[mid]
        : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export function formatDuration(ms) {
    const value = Number(ms) || 0;
    if (value <= 0) return '—';
    if (value < 60000) return `${Math.round(value / 1000)} s`;
    const minutes = value / 60000;
    return `${minutes.toFixed(minutes < 10 ? 1 : 0).replace('.', ',')} min`;
}

export function computeFlowStats(events = []) {
    const groups = new Map();
    events.forEach((event) => {
        if (!event?.flow) return;
        if (!groups.has(event.flow)) groups.set(event.flow, []);
        groups.get(event.flow).push(event);
    });

    const stats = [];
    groups.forEach((list, flow) => {
        const total = list.length;
        const done = list.filter((e) => e.outcome === 'done');
        const abandoned = list.filter((e) => e.outcome === 'abandoned').length;
        const errors = list.filter((e) => e.outcome === 'error').length;

        const durations = done.map((e) => Number(e.duration_ms) || 0).filter((ms) => ms > 0);
        const clicks = done.map((e) => Number(e.clicks) || 0).filter((n) => n > 0);

        const kindCounts = {};
        list.forEach((e) => {
            if (e.outcome !== 'error') return;
            const kind = e.error_kind || 'unbekannt';
            kindCounts[kind] = (kindCounts[kind] || 0) + 1;
        });

        const abandonRate = total ? abandoned / total : 0;
        const errorRate = total ? errors / total : 0;
        const medianMs = median(durations);
        const avgClicks = clicks.length
            ? Math.round((clicks.reduce((sum, n) => sum + n, 0) / clicks.length) * 10) / 10
            : 0;

        stats.push({
            flow,
            total,
            done: done.length,
            abandoned,
            errors,
            completionRate: total ? done.length / total : 0,
            abandonRate,
            errorRate,
            medianMs,
            avgClicks,
            errorKinds: Object.entries(kindCounts)
                .sort((a, b) => b[1] - a[1])
                .map(([kind, count]) => ({ kind, count })),
            // Handlungsbedarf: Abbrüche zuerst, dann Fehler, Klicks, Dauer
            needScore:
                abandonRate * 100 +
                errorRate * 40 +
                Math.min(avgClicks, 12) +
                (medianMs > 300000 ? 8 : 0),
        });
    });

    return stats.sort((a, b) => b.needScore - a.needScore);
}

/** Klartext-Hinweise, höchster Handlungsbedarf zuerst (max. 10). */
export function buildInsights(stats = []) {
    const items = [];
    stats.forEach((stat) => {
        if (stat.total < 3) return;
        const label = flowLabel(stat.flow);
        if (stat.abandonRate >= 0.2) {
            items.push({
                score: 100 * stat.abandonRate,
                text: `${label}: ${Math.round(stat.abandonRate * 100)} % der Abläufe werden abgebrochen (${stat.abandoned} von ${stat.total}).`,
            });
        }
        if (stat.errors >= 2) {
            const top = stat.errorKinds[0];
            items.push({
                score: 60 + 100 * stat.errorRate,
                text: `${label}: ${stat.errors} Fehler bei ${stat.total} Abläufen${top ? ` — meist „${top.kind}“` : ''}.`,
            });
        }
        if (stat.avgClicks >= 5) {
            items.push({
                score: stat.avgClicks * 2,
                text: `${label}: durchschnittlich ${String(stat.avgClicks).replace('.', ',')} Klicks bis zum Abschluss — Ablauf verschlanken.`,
            });
        }
        if (stat.medianMs >= 120000) {
            items.push({
                score: 15 + stat.medianMs / 60000,
                text: `${label}: Median ${formatDuration(stat.medianMs)} bis zum Abschluss — dauert zu lange.`,
            });
        }
    });
    return items.sort((a, b) => b.score - a.score).slice(0, 10).map((item) => item.text);
}