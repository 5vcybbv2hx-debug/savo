/**
 * Olli (Otter) — zentrale Schaltstelle für Reaktionen und Einstellungen.
 *
 * Reaktionen laufen über ein window-Event, damit jeder Auslöser (Stempeluhr,
 * Aufgaben) nur `olliReact(...)` aufrufen muss und die Anzeige zentral in
 * <OlliReactions /> (im Layout) passiert.
 */

export const OLLI_IMAGE =
    'https://base44.app/api/apps/69e6756d3c5299b2c62399f2/files/mp/public/69e6756d3c5299b2c62399f2/556eedb4b232844750809f9d59472e5b_B_sub.png';

const PREF_KEY = 'olli_reactions_enabled';

/** Standard: an. Nur ein ausdrückliches 'false' schaltet ab. */
export function isOlliEnabled() {
    try {
        return localStorage.getItem(PREF_KEY) !== 'false';
    } catch {
        return true;
    }
}

export function setOlliEnabled(enabled) {
    try {
        localStorage.setItem(PREF_KEY, enabled ? 'true' : 'false');
    } catch {
        /* Speicher voll/gesperrt — Einstellung gilt dann nur für diese Sitzung */
    }
    window.dispatchEvent(new CustomEvent('olli-pref-change', { detail: !!enabled }));
}

export const OLLI_PHRASES = {
    clock_in: [
        'Stampf! Los geht\u2019s.',
        'Schicht läuft.',
        'Bereit für den Abend.',
        'Stempel sitzt — guten Dienst!',
        'Auf geht\u2019s, ich bin dabei.',
    ],
    task_done: [
        'Sauber abgehakt.',
        'Wieder was geschafft.',
        'Erledigt — gut gemacht.',
        'Häkchen sitzt.',
        'Notiert. Weiter geht\u2019s.',
    ],
};

export function pickPhrase(kind) {
    const list = OLLI_PHRASES[kind] || [];
    if (list.length === 0) return '';
    return list[Math.floor(Math.random() * list.length)];
}

/**
 * Löst eine Olli-Reaktion aus.
 * kind: 'clock_in' | 'clock_out' | 'task_done'
 * Bei clock_out werden Stunden und Verdienst mitgegeben.
 */
export function olliReact(detail) {
    if (!isOlliEnabled()) return;
    window.dispatchEvent(new CustomEvent('olli-react', { detail }));
}