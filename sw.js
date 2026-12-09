/* Mars Jarvis – minimaler Service Worker (macht die Seite installierbar; alles kommt weiter frisch aus dem Netz) */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
