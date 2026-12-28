// Service worker: guarda solo los archivos de la app para que abra rápido y sin conexión.
// Los datos (Supabase, API de Albion, precios) nunca pasan por aquí: siempre se piden a la red.
const SHELL = 'agg-shell-v1'; // página y archivos compilados
const MEDIA = 'agg-media-v1'; // mapas e íconos, conforme se van viendo
const MAX_ASSETS = 12; // versiones viejas incluidas

// Desde la primera visita se guarda la página con sus archivos: así ya abre sin conexión.
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      const res = await fetch('/', { cache: 'no-store' });
      const html = await res.clone().text();
      const files = [...new Set(html.match(/\/assets\/[^"']+/g) || [])];
      await cache.addAll(files);
      await cache.put('/', res);
    })().catch(() => {}),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith('agg-') && n !== SHELL && n !== MEDIA).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

// Vercel responde index.html a cualquier ruta que no existe: eso no se guarda como si fuera el archivo.
const storable = (res) => res.ok && !(res.headers.get('content-type') || '').includes('text/html');

async function page(request) {
  try {
    const res = await fetch(request);
    if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
      const cache = await caches.open(SHELL);
      await cache.put('/', res.clone());
    }
    return res;
  } catch (err) {
    const saved = await caches.match('/', { cacheName: SHELL });
    if (saved) return saved;
    throw err;
  }
}

async function cacheFirst(request, name, max) {
  const cache = await caches.open(name);
  const saved = await cache.match(request);
  if (saved) return saved;
  const res = await fetch(request);
  if (storable(res)) {
    await cache.put(request, res.clone());
    if (max) {
      const old = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith('/assets/'));
      await Promise.all(old.slice(0, Math.max(0, old.length - max)).map((r) => cache.delete(r)));
    }
  }
  return res;
}

// Responde lo guardado y lo actualiza por detrás para la próxima vez.
async function refresh(event) {
  const cache = await caches.open(MEDIA);
  const saved = await cache.match(event.request);
  const fresh = fetch(event.request).then(async (res) => {
    if (storable(res)) await cache.put(event.request, res.clone());
    return res;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return saved;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/albion-api/')) return;
  if (request.mode === 'navigate') event.respondWith(page(request));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(cacheFirst(request, SHELL, MAX_ASSETS));
  else if (/^\/(img_avalonmap|icons|extra|pwa)\/|^\/item-names\.json$/.test(url.pathname)) event.respondWith(refresh(event));
});
