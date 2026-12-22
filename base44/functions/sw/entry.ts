// Version erhöhen, damit die neue SW-Version auf den Geräten greift.
const CACHE_NAME = 'barmanager-v5';
const STATIC_CACHE = 'barmanager-static-v5';
const DYNAMIC_CACHE = 'barmanager-dynamic-v5';

Deno.serve((req) => {
    const swCode = `
        const CACHE_NAME = 'barmanager-v5';
        const STATIC_CACHE = 'barmanager-static-v5';
        const DYNAMIC_CACHE = 'barmanager-dynamic-v5';
        
        const urlsToCache = [
            '/',
            '/Dashboard',
            '/Calendar',
            '/Cleaning',
            '/Warehouse',
            '/Reservations',
            '/MyArea'
        ];

        self.addEventListener('install', (event) => {
            console.log('[SW] Installing...');
            event.waitUntil(
                caches.open(STATIC_CACHE)
                    .then((cache) => {
                        console.log('[SW] Caching static assets');
                        // Einzelne Fehlschläge dürfen das Update nicht blockieren —
                        // sonst bleibt die alte SW-Version aktiv (alte Deep-Link-Logik).
                        return Promise.allSettled(urlsToCache.map((u) => cache.add(u)));
                    })
                    .then(() => self.skipWaiting())
            );
        });

        self.addEventListener('activate', (event) => {
            console.log('[SW] Activating...');
            const cacheWhitelist = [STATIC_CACHE, DYNAMIC_CACHE];
            event.waitUntil(
                caches.keys().then((cacheNames) => {
                    return Promise.all(
                        cacheNames.map((cacheName) => {
                            if (cacheWhitelist.indexOf(cacheName) === -1) {
                                console.log('[SW] Deleting old cache:', cacheName);
                                return caches.delete(cacheName);
                            }
                        })
                    );
                }).then(() => {
                    console.log('[SW] Claiming clients');
                    return self.clients.claim();
                })
            );
        });

        self.addEventListener('fetch', (event) => {
            if (event.request.method !== 'GET') return;
            
            const { url } = event.request;
            
            // Niemals Vite-Dev-Pfade cachen — verhindert stale /node_modules/.vite/deps
            // chunks, die einen React/react-dom Dispatcher-Mismatch auslösen.
            if (url.includes('/node_modules/.vite') || url.includes('/@vite') || url.includes('/@react-refresh') || url.includes('/src/')) {
                return;
            }
            
            // Cache-First für statische Assets (JS, CSS, Bilder)
            if (url.includes('/assets/') || url.match(/\\.(js|css|png|jpg|jpeg|svg|woff2?)$/)) {
                event.respondWith(
                    caches.match(event.request).then((response) => {
                        return response || fetch(event.request).then((fetchResponse) => {
                            return caches.open(STATIC_CACHE).then((cache) => {
                                cache.put(event.request, fetchResponse.clone());
                                return fetchResponse;
                            });
                        }).catch(() => {
                            console.log('[SW] Static asset failed to load:', url);
                        });
                    })
                );
                return;
            }
            
            // Network-First für API-Anfragen
            if (url.includes('/api/')) {
                event.respondWith(
                    fetch(event.request)
                        .then((response) => {
                            if (response.status === 200 && url.includes('/entities/')) {
                                const responseClone = response.clone();
                                caches.open(DYNAMIC_CACHE).then((cache) => {
                                    cache.put(event.request, responseClone);
                                });
                            }
                            return response;
                        })
                        .catch(() => {
                            return caches.match(event.request).then((response) => {
                                if (response) {
                                    console.log('[SW] Serving cached API response for:', url);
                                    return response;
                                }
                                return new Response(
                                    JSON.stringify({ 
                                        error: 'Offline', 
                                        message: 'Diese Anfrage ist offline nicht verfügbar',
                                        offline: true
                                    }),
                                    { 
                                        headers: { 'Content-Type': 'application/json' },
                                        status: 503
                                    }
                                );
                            });
                        })
                );
                return;
            }
            
            // Network-First für Seiten/Navigation — neue Publishs sofort aktiv.
            // Cache-First hat stale HTML mit alten Asset-Hashes geliefert, die nach
            // einem Deploy 404ten → React ohne Event-Handler → Buttons nicht klickbar.
            event.respondWith(
                fetch(event.request).then((fetchResponse) => {
                    if (fetchResponse.status === 200) {
                        const responseClone = fetchResponse.clone();
                        caches.open(DYNAMIC_CACHE).then((cache) => {
                            cache.put(event.request, responseClone);
                        });
                    }
                    return fetchResponse;
                }).catch(() => {
                    return caches.match(event.request).then((response) => {
                        if (response) return response;
                        return new Response(
                            JSON.stringify({ 
                                error: 'Offline', 
                                message: 'Diese Seite ist offline nicht verfügbar' 
                            }),
                            { 
                                headers: { 'Content-Type': 'application/json' },
                                status: 503
                            }
                        );
                    });
                })
            );
        });

        // Push-Benachrichtigungen
        self.addEventListener('push', (event) => {
            console.log('[SW] Push notification received');
            
            // OneSignal zeigt seine eigenen Pushes (inkl. Klick-Ziel) selbst.
            // Hier nur fremde Roh-Pushes anzeigen — sonst entstünde eine zweite
            // Meldung ohne Deep-Link.
            let payload = null;
            try {
                payload = event.data ? event.data.json() : null;
            } catch (e) {
                payload = null;
            }
            if (!payload || payload.custom || payload.headings) return;

            let data = {
                title: payload.title || 'Neue Benachrichtigung',
                body: payload.body || 'Sie haben eine neue Nachricht',
                icon: payload.icon || '/icon-192.png'
            };
            
            if (payload.data && typeof payload.data === 'object') {
                data.data = payload.data;
            }
            
            const options = {
                body: data.body,
                icon: data.icon || '/icon-192.png',
                badge: data.badge || '/icon-192.png',
                vibrate: [200, 100, 200],
                data: data.data || {},
                actions: [
                    { action: 'open', title: 'Öffnen' },
                    { action: 'close', title: 'Schließen' }
                ]
            };
            
            event.waitUntil(
                self.registration.showNotification(data.title, options)
            );
        });

        self.addEventListener('notificationclick', (event) => {
            console.log('[SW] Notification clicked');
            event.notification.close();
            
            if (event.action === 'close') {
                return;
            }
            
            // Deep-Link-Ziel aus allen gängigen Feldern — auch verschachtelt,
            // wie OneSignal eigene Zusatzdaten ablegt (custom / a).
            const pickTarget = (d) => {
                if (!d) return null;
                const nested = [d.custom, d.a, d.custom && d.custom.a].filter(Boolean);
                const candidates = [d.route, d.url, d.u];
                nested.forEach((n) => {
                    candidates.push(n.route, n.url, n.u);
                    if (n.data) candidates.push(n.data.route, n.data.url);
                });
                return candidates.find((v) => typeof v === 'string' && v.length > 0) || null;
            };
            const notifData = event.notification.data || {};
            const target = pickTarget(notifData) || '/Notifications';
            let route = target;
            try {
                const parsed = new URL(target, self.location.origin);
                route = parsed.pathname + parsed.search + parsed.hash;
            } catch (e) {
                route = target;
            }
            const absoluteUrl = self.location.origin + route;
            
            event.waitUntil(
                clients.matchAll({ type: 'window', includeUncontrolled: true })
                    .then((clientList) => {
                        const existing = clientList.find((c) => c.url.indexOf(self.location.origin) === 0 && 'focus' in c);
                        if (existing) {
                            // Offenes Fenster fokussieren und auf die Zielroute ziehen —
                            // kein zweites Fenster öffnen.
                            // postMessage navigiert im offenen Fenster per Router,
                            // navigate() ist das Sicherheitsnetz, falls noch kein
                            // Listener hängt — Zielseite öffnet in beiden Fällen.
                            try {
                                existing.postMessage({ type: 'NOTIFICATION_CLICKED', url: route });
                            } catch (e) {}
                            return existing.focus()
                                .catch(() => {})
                                .then(() => {
                                    if (typeof existing.navigate === 'function') {
                                        return Promise.resolve(existing.navigate(absoluteUrl)).catch(() => {});
                                    }
                                });
                        }
                        if (clients.openWindow) {
                            return clients.openWindow(absoluteUrl);
                        }
                    })
            );
        });
    `;

    return new Response(swCode, {
        headers: {
            'Content-Type': 'application/javascript',
            'Service-Worker-Allowed': '/'
        }
    });
});