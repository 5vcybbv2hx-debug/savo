import { base44 } from '@/api/base44Client';
import { round2, fmtEUR, DEFAULT_TARGET, sollNachLohn } from './cashBagDenoms';

/**
 * Fehlbeträge bei „Geldbeutel zählen".
 * Fehlbeträge werden ausschließlich vermerkt (Datum, Beutel/Person, Betrag, wer gezählt hat)
 * — keine Buchung in Kasse, kein Schwund, keine Auswirkung auf Umsatz oder Kassenbestand.
 */

/** Einziger Empfänger der Auffälligkeits-Warnung: Pierre Hugendubel. */
export const PIERRE_ID = '6956ee399bcc60ae02132395';

/** Auffällig: einzelner Fehlbetrag ab 20,00 € … */
export const DEFICIT_SINGLE_LIMIT = 20;

/** … oder zwei Fehlbeträge derselben Person innerhalb von 30 Tagen. */
export const DEFICIT_WINDOW_DAYS = 30;

const asArray = (res) => (Array.isArray(res) ? res : (res?.items ?? []));

/**
 * Differenz eines gespeicherten Beutels gegen das um die Lohnentnahme
 * bereinigte Soll: total − (target_total − lohn_entnommen).
 */
export const bereinigteDifferenz = (row) => round2(
    (Number(row?.total) || 0) - sollNachLohn(row?.target_total ?? DEFAULT_TARGET, row?.lohn_entnommen)
);

export const isoDaysAgo = (days) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toISOString().slice(0, 10);
};

export const fmtDay = (iso) => {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${d}.${m}.${y}`;
};

/** Fehlbeträge je Person im Zeitraum: Anzahl, Summe, letzter Fall mit Datum. */
export async function loadDeficits(days) {
    const rows = asArray(await base44.entities.CashBagCount.filter(
        { difference: { $lt: 0 }, date: { $gte: isoDaysAgo(days) } },
        { sort: '-date', limit: 500 }
    ));

    const byLabel = new Map();
    rows.forEach((row) => {
        const diff = bereinigteDifferenz(row);
        if (diff >= 0) return;
        const label = (row.bag_label || '').trim() || '—';
        const amount = round2(Math.abs(diff));
        const entry = byLabel.get(label) || { label, count: 0, sum: 0, last: row.date };
        entry.count += 1;
        entry.sum = round2(entry.sum + amount);
        if (row.date && (!entry.last || row.date > entry.last)) entry.last = row.date;
        byLabel.set(label, entry);
    });

    return [...byLabel.values()].sort((a, b) => b.sum - a.sum);
}

/**
 * Prüft nach dem Speichern eines Beutels, ob der Fehlbetrag auffällig ist.
 * Dann Push + Glocke an Pierre — kein Doppel-Push für denselben Fall.
 */
export async function checkDeficitAlert({ bagId, date, label, amount, countedByName }) {
    const value = round2(amount);
    if (value <= 0 || !label) return;

    const recent = asArray(await base44.entities.CashBagCount.filter(
        { bag_label: label, difference: { $lt: 0 }, date: { $gte: isoDaysAgo(DEFICIT_WINDOW_DAYS) } },
        { sort: '-date', limit: 100 }
    ));
    // Nur echte Fehlbeträge nach bereinigtem Soll zählen.
    const recentDeficits = recent.filter((row) => bereinigteDifferenz(row) < 0);
    if (recentDeficits.length < 2 && value < DEFICIT_SINGLE_LIMIT) return;

    if (bagId) {
        const already = asArray(await base44.entities.Notification.filter(
            { recipient_id: PIERRE_ID, related_id: bagId },
            { sort: '-created_date', limit: 1 }
        ));
        if (already.length > 0) return;
    }

    const route = `/DailyAnalysis?date=${date}`;
    const message = `${label}: ${fmtEUR(value)} am ${fmtDay(date)}${countedByName ? ` (gezählt: ${countedByName})` : ''}`;

    await base44.entities.Notification.create({
        type: 'alert',
        title: 'Fehlbetrag Geldbeutel',
        message,
        category: 'system',
        priority: 'kritisch',
        recipient_id: PIERRE_ID,
        related_id: bagId,
        url: route,
    });

    await base44.functions.invoke('sendPushNotification', {
        title: 'Fehlbetrag Geldbeutel',
        message,
        external_user_id: PIERRE_ID,
        url: route,
    });
}