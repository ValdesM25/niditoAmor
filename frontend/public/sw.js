// Service worker offline-first para el "app shell" (HTML/CSS/JS estáticos).
// Los datos (movimientos, congelados, config) NO pasan por aquí — esos ya
// viven en IndexedDB y se sincronizan con la cola de src/sincronizacion/sync.ts.
// Este worker solo se encarga de que la app abra sin red.

const CACHE_NAME = "nidito-amor-v2";
const RUTAS_FIJAS = ["/manifest.json", "/icon-192.png", "/icon-512.png", "/insignia.png"];

function assetsEn(texto) {
  return [...new Set(texto.match(/\/assets\/[\w.-]+/g) ?? [])];
}

async function asegurar(cache, ruta) {
  const guardada = await cache.match(ruta);
  if (guardada) return guardada;
  const respuesta = await fetch(ruta);
  if (!respuesta.ok) throw new Error(`No se pudo guardar ${ruta}`);
  await cache.put(ruta, respuesta.clone());
  return respuesta;
}

// Guarda la versión publicada completa. El HTML se escribe al final: así nunca
// queda en caché un index que apunte a un JS o una letra que todavía no están.
async function guardarShell() {
  const cache = await caches.open(CACHE_NAME);
  const index = await fetch("/", { cache: "no-cache" });
  if (!index.ok) throw new Error("No se pudo bajar la app");
  const assets = assetsEn(await index.clone().text());
  for (const ruta of assets) {
    const respuesta = await asegurar(cache, ruta);
    if (ruta.endsWith(".css")) {
      await Promise.all(assetsEn(await respuesta.text()).map((letra) => asegurar(cache, letra)));
    }
  }
  await cache.put("/", index);
}

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(RUTAS_FIJAS))
      .then(guardarShell)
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

  // Abrir la app, también desde un atajo ("/?ir=nuevo"): se sirve lo guardado al
  // toque y de fondo se deja lista la versión nueva para la próxima vez.
  if (evento.request.mode === "navigate") {
    evento.waitUntil(guardarShell().catch(() => {}));
    evento.respondWith(caches.match("/").then((enCache) => enCache || fetch(evento.request)));
    return;
  }

  // Los /assets/ llevan un hash en el nombre: si están guardados, nunca cambian.
  if (url.pathname.startsWith("/assets/")) {
    evento.respondWith(caches.open(CACHE_NAME).then((cache) => asegurar(cache, url.pathname)));
    return;
  }

  // Lo demás (íconos, manifest): primero la red, y lo guardado si no hay.
  evento.respondWith(fetch(evento.request).catch(async () => (await caches.match(evento.request)) ?? Response.error()));
});

// ---- Avisos (los manda backend/avisos) ----

self.addEventListener("push", (evento) => {
  const { titulo = "Nidito", cuerpo = "", ir = "", etiqueta } = evento.data?.json() ?? {};
  evento.waitUntil(
    Promise.all([
      self.registration.showNotification(titulo, {
        body: cuerpo,
        tag: etiqueta,
        icon: "/icon-192.png",
        badge: "/insignia.png",
        data: { ir },
      }),
      // Si la app está abierta, que traiga de una vez lo que acaba de pasar.
      self.clients
        .matchAll({ type: "window" })
        .then((ventanas) => ventanas.forEach((ventana) => ventana.postMessage({ sincronizar: true }))),
    ]),
  );
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const { ir } = evento.notification.data ?? {};
  evento.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async ([ventana]) => {
      if (!ventana) return self.clients.openWindow(ir ? `/?ir=${ir}` : "/");
      await ventana.focus();
      ventana.postMessage({ ir });
    }),
  );
});
