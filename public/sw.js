/*
 * Apron Pocket offline shell for the GitHub Pages copy.
 *
 * Shifts live in IndexedDB, not here. This worker only keeps the app's own files, so the
 * Home Screen app still opens with no signal (a break room, a parking lot).
 *
 * - Pages: network first, so a new build shows up as soon as there is signal. With no
 *   signal, the last copy of the page that loaded.
 * - Build files under /_expo/ and /assets/ have content hashes in their names, so a cached
 *   copy is never stale: cache first.
 * - Everything else in the site (icons, manifest, PDF reader): network first, cache as backup.
 * - version.json and this file always go to the network.
 *
 * The deploy workflow swaps the BUILD placeholder below for the commit, so each deploy installs
 * a fresh worker and drops the previous build's files. The page only registers this worker in
 * a deployed build, never on the dev server.
 */
const BUILD = "tiptracker-build-id";
const CACHE = `apron-pocket-${BUILD}`;
const SCOPE = new URL(self.registration.scope).pathname; // "/tiptracker/"
const SHELL = SCOPE;

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("apron-pocket-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

/** The page itself, plus every script, stylesheet, and icon it names. */
async function precache() {
  const cache = await caches.open(CACHE);
  const response = await fetch(new Request(SHELL, { cache: "reload" }));
  if (!response.ok) return;
  await cache.put(SHELL, response.clone());
  const html = await response.text();
  const urls = new Set();
  for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const url = new URL(match[1], self.registration.scope);
    if (url.origin === self.location.origin && url.pathname.startsWith(SCOPE) && url.pathname !== SCOPE) urls.add(url.href);
  }
  await Promise.all([...urls].map((url) => cache.add(new Request(url, { cache: "reload" })).catch(() => undefined)));
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  if (url.pathname.endsWith("/version.json") || url.pathname.endsWith("/sw.js")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, SHELL));
    return;
  }
  const hashed = url.pathname.startsWith(`${SCOPE}_expo/`) || url.pathname.startsWith(`${SCOPE}assets/`);
  event.respondWith(hashed ? cacheFirst(request) : networkFirst(request, request));
});

async function networkFirst(request, key) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    // A deep link is served from 404.html with status 404, so only a 200 replaces the saved page.
    if (response.ok) await cache.put(key, response.clone());
    return response;
  } catch (error) {
    const saved = await cache.match(key);
    if (saved) return saved;
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}
