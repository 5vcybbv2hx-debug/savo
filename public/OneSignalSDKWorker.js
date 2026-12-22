// sw-build: 3 (Deep-Link-Handling: url + data.route) — Versionskommentar erzwingt das Update des Service Workers
// v=3 erzwingt einen frischen Abruf des Deep-Link-Codes statt der HTTP-Cache-Kopie.
importScripts('/api/functions/sw?v=3');
importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");
