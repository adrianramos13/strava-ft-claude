/* Service worker: la app funciona sin conexión. */
const VERSION = 'entreno-v24';
const APP = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'js/analysis.js', 'js/fuentes.js', 'js/importar.js', 'js/charts.js', 'js/panel.js', 'js/musculos.js', 'js/kpi.js', 'js/mapa.js', 'js/actividades.js', 'js/cuerpo.js', 'js/retos.js', 'js/perfil.js', 'js/nutricion.js', 'js/alimentacion.js', 'js/fusion.js', 'js/nube.js', 'js/app.js', 'js/dispositivos.js', 'js/sync.js',
  'https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(APP)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// red primero (para recibir mejoras), caché si no hay conexión; mapas, fuentes y sincronización van directos a la red
self.addEventListener('fetch', (e) => {
  const {url} = e.request, propio = url.startsWith(self.location.origin);
  if (e.request.method !== 'GET' || (!propio && !url.startsWith('https://cdnjs.cloudflare.com/'))) return;
  e.respondWith(fetch(e.request, propio ? {cache: 'no-cache'} : {}).then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request, {ignoreSearch: true}).then((r) => r || caches.match('index.html'))));
});
