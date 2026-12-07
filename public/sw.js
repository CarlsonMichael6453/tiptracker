/*
 * Apron Pocket offline shell for the GitHub Pages copy.
 *
 * Shifts live in IndexedDB, not here. This worker only keeps the app's own files, so the
 * Home Screen app still opens with no signal (a break room, a parking lot).
 *
 * - Pages: network first, so a new build shows up as soon as there is signal. With no
 *   signal, the last copy of the page that loaded. If the whole site answers 404 (the
 *   address moved, or nothing is published there anymore), the last copy too, so the
 *   shifts kept on this phone still open.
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
const SCOPE = new URL(self.registration.scope).pathname; // the site path, with a slash at each end
const SHELL = SCOPE;
// The address is part of the cache name, so a copy at one address never clears the files
// a copy at another address (an old one, after a move) still opens from.
const PREFIX = `apron-pocket:${SCOPE}:`;
const CACHE = `${PREFIX}${BUILD}`;
// Cache names before the address was part of them.
const LEGACY = /^apron-pocket-/;

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then(async (keys) => {
        const older = keys.filter((key) => (key.startsWith(PREFIX) && key !== CACHE) || LEGACY.test(key));
        await carryOver(older);
        await Promise.all(older.map((key) => caches.delete(key)));
      })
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

/**
 * Fonts and images the app loaded at run time never appear in the page, so precache() can't
 * find them. Their names carry content hashes, so copies from the previous build are still right.
 */
async function carryOver(keys) {
  const cache = await caches.open(CACHE);
  for (const key of keys) {
    const old = await caches.open(key);
    for (const request of await old.keys()) {
      const path = new URL(request.url).pathname;
      if (!isHashed(path) || (await cache.match(request))) continue;
      const response = await old.match(request);
      if (response) await cache.put(request, response);
    }
  }
}

function isHashed(pathname) {
  return pathname.startsWith(`${SCOPE}_expo/`) || pathname.startsWith(`${SCOPE}assets/`);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  if (url.pathname.endsWith("/version.json") || url.pathname.endsWith("/sw.js")) return;

  if (request.mode === "navigate") {
    event.respondWith(page(request));
    return;
  }
  event.respondWith(isHashed(url.pathname) ? cacheFirst(request) : networkFirst(request));
});

async function page(request) {
  const cache = await caches.open(CACHE);
  let response;
  try {
    response = await fetch(request);
  } catch (error) {
    const saved = await cache.match(SHELL);
    if (saved) return saved;
    throw error;
  }
  // A deep link is served from 404.html with status 404, so only a 200 replaces the saved page.
  if (response.ok) {
    await cache.put(SHELL, response.clone());
    return response;
  }
  // That same 404 is also what every page gets once the site is gone. Only then is
  // version.json missing too.
  if (response.status === 404 && (await siteGone())) {
    const saved = await cache.match(SHELL);
    if (saved) return saved;
  }
  return response;
}

async function siteGone() {
  try {
    const check = await fetch(`${SCOPE}version.json?t=${Date.now()}`, { cache: "no-store" });
    return check.status === 404;
  } catch (error) {
    return false;
  }
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  let response;
  try {
    response = await fetch(request);
  } catch (error) {
    const saved = await cache.match(request);
    if (saved) return saved;
    throw error;
  }
  if (response.ok) {
    await cache.put(request, response.clone());
    return response;
  }
  // This build saved the file while it was published, so a miss now means the site is gone.
  return (await cache.match(request)) ?? response;
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}
