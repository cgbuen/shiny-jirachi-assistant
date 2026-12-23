/* Service worker for the deployed site. tools/sw-plugin.mjs copies this file to dist/sw.js at build
   time and replaces the VERSION and PRECACHE lines with the build's version and file list.

   It only makes the site open offline. Pages come from the network first and fall back to the
   cache (after 3 seconds without an answer), so an online visit always gets the latest deploy. Files with a hash in their name come
   from the cache first. A new worker installs in the background and waits until no tab uses the
   old one, so a page that is already open (a running timer, say) is never swapped underneath. */
/* global setTimeout */
const VERSION = 'dev';
const PRECACHE = [];
const CACHE = 'sja-' + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith('sja-') && key !== CACHE).map((key) => caches.delete(key))),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === '/sw.js') return;
  event.respondWith(request.mode === 'navigate' ? page(event) : file(event));
});

// How long a page waits for the network when a cached copy exists. A slow connection then opens the cached page
// instead of hanging, and the late response still refreshes the cache for the next visit.
const NETWORK_WAIT_MS = 3000;

async function page(event) {
  const cache = await caches.open(CACHE);
  const network = fetch(event.request);
  event.waitUntil(
    network.then((response) => {
      if (response.ok && new URL(event.request.url).pathname === '/') return cache.put('/', response.clone());
    }).catch(() => {}),
  );
  const cached = await cache.match('/');
  if (!cached) return network;
  const late = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_WAIT_MS));
  return Promise.race([network.catch(() => cached), late]);
}

async function file(event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  if (response.ok) event.waitUntil(cache.put(event.request, response.clone()));
  return response;
}
