/* Budget Keeper offline service worker.
   Bump CACHE_VERSION whenever application files change. */
const CACHE_PREFIX = 'budget-keeper-';
const CACHE_VERSION = 'v8-pockets';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;
const APP_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Installation fails visibly rather than claiming offline readiness
    // when one of the essential application files cannot be cached.
    await cache.addAll(APP_FILES);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Only handle this small static app shell; leave unrelated same-origin
  // requests and any hosting-provider endpoints alone.
  const appPaths = new Set([
    new URL('./', self.registration.scope).pathname,
    new URL('./index.html', self.registration.scope).pathname,
    new URL('./manifest.webmanifest', self.registration.scope).pathname,
    new URL('./icon-192.png', self.registration.scope).pathname,
    new URL('./icon-512.png', self.registration.scope).pathname
  ]);
  if (!appPaths.has(url.pathname)) return;

  const cachePromise = caches.open(CACHE_NAME);
  const cacheKey = request.mode === 'navigate'
    ? new URL('./index.html', self.registration.scope).href
    : request.url;
  const refreshPromise = fetch(request).then(async response => {
    if (response && response.ok) {
      const cache = await cachePromise;
      await cache.put(cacheKey, response.clone());
    }
    return response;
  }).catch(() => null);
  // Register background work synchronously while the fetch event is active.
  event.waitUntil(refreshPromise.then(() => undefined));
  event.respondWith((async () => {
    const cache = await cachePromise;
    const cached = await cache.match(cacheKey, { ignoreSearch: true });
    if (cached) return cached;

    const response = await refreshPromise;
    if (response) return response;

    if (request.mode === 'navigate') {
      const fallback = await cache.match(new URL('./index.html', self.registration.scope).href);
      if (fallback) return fallback;
    }
    return new Response('This Budget Keeper resource is not available offline yet. Open the app once while connected to the internet.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  })());
});
