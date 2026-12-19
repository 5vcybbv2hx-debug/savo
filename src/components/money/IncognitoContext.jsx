import { useSyncExternalStore } from 'react';

/**
 * Globaler Inkognito-Modus für Geldbeträge.
 *
 * Der Zustand lebt nur im Speicher (Modul-Store, kein Context-Provider nötig):
 * Er gilt beim Navigieren zwischen Seiten weiter, ist nach einem Neuladen der
 * App aber wieder verdeckt (Standard). Nichts wird am Konto oder im Browser
 * gespeichert.
 */
let hidden = true;
const listeners = new Set();

function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function setIncognitoHidden(value) {
    const next = Boolean(value);
    if (next === hidden) return;
    hidden = next;
    listeners.forEach(l => l());
}

export function toggleIncognito() {
    setIncognitoHidden(!hidden);
}

export function useIncognito() {
    const isHidden = useSyncExternalStore(
        subscribe,
        () => hidden,
        () => true
    );
    return { hidden: isHidden, setHidden: setIncognitoHidden, toggle: toggleIncognito };
}