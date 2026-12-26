/*
 * JARVIS service worker.
 * - Cache-first for /_next/static/* and same-origin static assets (immutable build output, icons, fonts).
 * - Network-only for navigations (authenticated HTML is never stored, so logout leaves nothing behind),
 *   falling back to /offline.html when the network is gone.
 * - Unhashed scripts (e.g. /whisper-worker.js) are network-first so a deploy is never masked by a stale copy.
 * - /api/* is never cached — every API call hits the network.
 */
const CACHE = "jarvis-v3";
const PRECACHE = ["/offline.html", "/manifest.json", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

const STATIC_PATTERN =
  /\.(?:css|js|map|woff2?|ttf|otf|png|jpe?g|gif|webp|avif|svg|ico|mp3|ogg|wav)$/;

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Dev origins: the dev server's chunk URLs are reused across rebuilds, so
  // cache-first here serves stale JS against fresh HTML (hydration errors).
  // Any SW installed on localhost predates the production-only registration
  // guard — pass every request through and remove the registration.
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]") {
    event.respondWith(fetch(request));
    self.registration.unregister().catch(() => {});
    caches.keys().then((keys) => keys.forEach((key) => caches.delete(key)));
    return;
  }
  if (url.pathname.startsWith("/api/")) return; // API responses are never cached

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request)); // content-hashed → immutable
    return;
  }
  if (STATIC_PATTERN.test(url.pathname)) {
    // Unhashed assets can change between deploys; scripts must stay fresh.
    event.respondWith(/\.(?:js|map)$/.test(url.pathname) ? networkFirst(request) : cacheFirst(request));
  }
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    // Never persist authenticated page HTML; static assets are fine to keep.
    if (response.ok && request.mode !== "navigate") {
      const cache = await caches.open(CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = (await caches.match(request)) || (await caches.match("/offline.html"));
    return (
      cached ||
      new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })
    );
  }
}
