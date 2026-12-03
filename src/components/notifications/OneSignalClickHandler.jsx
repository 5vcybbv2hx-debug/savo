import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Zentraler OneSignal-Click-Handler.
 *
 * Nimmt das Ziel aus `data.route` (Fallback `url`) und navigiert per Router
 * dorthin — ohne die App neu zu laden. Ist die App geschlossen, öffnet der
 * Service Worker die Route normal.
 */
function toAppPath(target) {
    if (!target) return null;
    try {
        const url = new URL(target, window.location.origin);
        return `${url.pathname}${url.search}${url.hash}`;
    } catch {
        return target;
    }
}

export default function OneSignalClickHandler() {
    const navigate = useNavigate();

    useEffect(() => {
        const go = (target) => {
            const path = toAppPath(target);
            if (path) navigate(path);
        };

        // 1) Klick auf eine Push-Nachricht, während die App offen ist
        window.OneSignalDeferred = window.OneSignalDeferred || [];
        window.OneSignalDeferred.push(async (OneSignal) => {
            try {
                OneSignal.Notifications?.addEventListener('click', (event) => {
                    const data = event?.notification?.additionalData || {};
                    go(data.route || data.url || event?.notification?.url || event?.result?.url);
                });
            } catch (err) {
                console.warn('[OneSignal] Click-Handler nicht registriert:', err);
            }
        });

        // 2) Service Worker hat ein bestehendes Fenster fokussiert
        const onMessage = (event) => {
            if (event.data?.type === 'NOTIFICATION_CLICKED') go(event.data.url);
        };
        const sw = navigator.serviceWorker;
        sw?.addEventListener?.('message', onMessage);
        return () => sw?.removeEventListener?.('message', onMessage);
    }, [navigate]);

    return null;
}