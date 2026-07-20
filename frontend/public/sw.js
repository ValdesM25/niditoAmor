// Service worker offline-first para el "app shell" (HTML/CSS/JS estáticos).
// Los datos (movimientos, congelados, config) NO pasan por aquí — esos ya
// viven en IndexedDB y se sincronizan con la cola de src/sincronizacion/sync.ts.
// Este worker solo se encarga de que la app abra sin red.

const CACHE_NAME = "nidito-amor-v1";
const RUTAS_PRECACHE = ["/", "/manifest.json", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(RUTAS_PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nombres) => Promise.all(nombres.filter((nombre) => nombre !== CACHE_NAME).map((nombre) => caches.delete(nombre))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (evento) => {
  const url = new URL(evento.request.url);

  // Solo cacheamos el propio origen (app shell). Las llamadas a la API y a
  // Cognito son de otros dominios y deben ir siempre directo a la red.
  if (evento.request.method !== "GET" || url.origin !== self.location.origin) return;

  evento.respondWith(
    caches.match(evento.request).then((enCache) => {
      const enRed = fetch(evento.request)
        .then((respuesta) => {
          if (respuesta.ok) {
            const copia = respuesta.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(evento.request, copia));
          }
          return respuesta;
        })
        .catch(() => enCache);

      // stale-while-revalidate: si hay algo en cache, se sirve al toque
      // (rápido, funciona sin red) y de fondo se refresca desde la red.
      return enCache || enRed;
    }),
  );
});
