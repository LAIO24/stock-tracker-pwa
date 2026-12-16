const CACHE_NAME = 'stp-shell-v12';
const APP_SHELL = [
  '/',
  '/styles.css',
  '/app.js',
  '/manifest.json',
  '/icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const reqUrl = event.request.url || '';
  if (
    reqUrl.includes('script.google.com') ||
    reqUrl.includes('script.googleusercontent.com') ||
    reqUrl.includes('generativelanguage.googleapis.com')
  ) {
    return;
  }

  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  if (url.pathname.toLowerCase().endsWith('/index.html')) {
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.redirected && request.mode === 'navigate') {
            return Response.redirect(response.url, 302);
          }
          if (response && response.ok && !response.redirected) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached || (request.mode === 'navigate' ? caches.match('/') : undefined));

      return cached || networkFetch;
    })
  );
});
