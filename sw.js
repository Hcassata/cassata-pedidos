// Service worker de Cassata Pedidos: permite abrir la app sin conexión.
// - La página se pide siempre a la red primero (así las actualizaciones llegan); si no hay red, se usa la copia.
// - Imágenes y tipografías: copia local + refresco en segundo plano.
// - Nunca toca las llamadas al servidor de pedidos (script.google.com) ni a otros dominios.
const CACHE = 'cassata-v1';
const BASICOS = ['./', 'index.html', 'manifest.json', 'icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASICOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  const mismoOrigen = url.origin === self.location.origin;
  const fuentes = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!mismoOrigen && !fuentes) return;
  if (url.searchParams.has('c')) return;                      // comprobación de versión: siempre a la red
  const esPagina = req.mode === 'navigate' || /\/(index\.html)?$/.test(url.pathname);
  if (esPagina) {
    e.respondWith(
      fetch(req, { cache: 'no-store' }).then(r => {
        const copia = r.clone(); caches.open(CACHE).then(c => c.put('index.html', copia)); return r;
      }).catch(() => caches.match('index.html'))
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(hit => {
      const red = fetch(req).then(r => { if (r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(req, copia)); } return r; }).catch(() => hit);
      return hit || red;
    })
  );
});
