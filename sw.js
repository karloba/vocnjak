// Service worker: cache-first app shell. Bump CACHE_VERSION on every deploy.
// All URLs are RELATIVE so the app works under the /vocnjak/ GitHub Pages prefix.

const CACHE_VERSION = 'orchard-v6';

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/constants.js',
  './js/db.js',
  './js/i18n.js',
  './js/ui.js',
  './js/scope.js',
  './js/photos.js',
  './js/backup.js',
  './js/views/dashboard.js',
  './js/views/trees.js',
  './js/views/tree-form.js',
  './js/views/tree-detail.js',
  './js/views/record-form.js',
  './js/views/map.js',
  './js/views/settings.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      // cache:'no-cache' revalidates with the server, so a new SW version can't
      // precache stale files out of the HTTP cache (GitHub Pages max-age=600).
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'no-cache' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Only touch our own caches: username.github.io shares one origin across
      // ALL of the user's project sites, so never delete other apps' caches.
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('orchard-') && k !== CACHE_VERSION).map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  // Navigations always get the app shell (hash routing → same document)
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((hit) => hit || fetch(request)),
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((hit) => hit || fetch(request)),
  );
});
