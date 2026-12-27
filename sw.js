const CACHE_NAME = 'stp-shell-v20';
const APP_SHELL = [
  '/',
  '/styles.css',
  '/app.js',
  '/manifest.json',
  '/icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        APP_SHELL.map((url) =>
          fetch(url, { cache: 'reload', credentials: 'same-origin' })
            .then((resp) => {
              if (resp && resp.ok && !resp.redirected) {
                return cache.put(url, resp);
              }
              return undefined;
            })
            .catch(() => undefined)
        )
      )
    )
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
  const { request } = event;
  if (request.method !== 'GET') return;

  let reqUrlObj;
  try {
    reqUrlObj = new URL(request.url);
  } catch (_) {
    return;
  }

  if (
    reqUrlObj.origin !== self.location.origin ||
    reqUrlObj.hostname.includes('generativelanguage.googleapis.com') ||
    reqUrlObj.hostname.includes('script.google.com') ||
    reqUrlObj.hostname.includes('script.googleusercontent.com')
  ) {
    return;
  }

  if (reqUrlObj.pathname.toLowerCase().endsWith('/index.html')) {
    return;
  }

  event.respondWith(
    fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' })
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
      .catch(() =>
        caches.match(request).then(
          (cached) => cached || (request.mode === 'navigate' ? caches.match('/') : undefined)
        )
      )
  );
});
