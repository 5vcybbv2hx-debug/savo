import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import '@fontsource/bebas-neue/latin-400.css'
import '@fontsource/bebas-neue/latin-ext-400.css'
import '@fontsource/jost/latin-300.css'
import '@fontsource/jost/latin-ext-300.css'
import '@fontsource/jost/latin-400.css'
import '@fontsource/jost/latin-ext-400.css'
import '@fontsource/jost/latin-500.css'
import '@fontsource/jost/latin-ext-500.css'
import '@fontsource/jost/latin-600.css'
import '@fontsource/jost/latin-ext-600.css'
import '@fontsource/jost/latin-700.css'
import '@fontsource/jost/latin-ext-700.css'

// Suppress benign "ResizeObserver loop completed with undelivered notifications"
// — a harmless browser warning triggered by layout thrash (charts, animations).
function suppressResizeObserverLoop(e) {
  if (e.message && e.message.includes('ResizeObserver loop')) {
    e.stopImmediatePropagation();
    e.preventDefault();
  }
}
window.addEventListener('error', suppressResizeObserverLoop, true);
window.addEventListener('unhandledrejection', (e) => {
  const msg = (e.reason && e.reason.message) || String(e.reason);
  if (msg.includes('ResizeObserver loop')) e.preventDefault();
});

// Only initialize OneSignal on production domain or localhost
if (window.location.hostname === 'bar-shift-pro-fc3522b9.base44.app' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (OneSignal) => {
        await OneSignal.init({
            appId: '664fda20-f8c7-411a-928f-217c855bb2bb',
            serviceWorkerPath: '/OneSignalSDKWorker.js',
            notifyButton: { enable: false },
            allowLocalhostAsSecureOrigin: true,
        });
    });
}

// Build: 2026-06-26 (rebuild #2 — force cache clear)
ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)