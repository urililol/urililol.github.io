/**
 * UniNotas — Network-First Service Worker for Offline Read-Only Access
 * Online: always serves fresh files from GitHub Pages & updates cache.
 * Offline: falls back to cached static app shell so the device's offline copy opens cleanly.
 * Never caches Firebase Auth / Firestore requests (cloud always stays live).
 */
const CACHE_NAME = 'uninotas-shell-v5';
const SHELL_ASSETS = [
  './',
  './index.html',
  './favicon.svg',
  './styles.css',
  './js/firebase-config.js',
  './js/defaultData.js',
  './js/engine.js',
  './js/charts.js',
  './js/excel-importer.js',
  './js/firebase-service.js',
  './js/app.js'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(SHELL_ASSETS); })
      .then(function () { return self.skipWaiting(); })
      .catch(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (k) { return k !== CACHE_NAME; })
            .map(function (k) { return caches.delete(k); })
        );
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url = new URL(req.url);
  // Only handle same-origin static files without query params; never intercept Firebase / Google APIs
  if (url.origin !== self.location.origin || url.search) return;

  event.respondWith(
    fetch(req)
      .then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy);
          });
        }
        return res;
      })
      .catch(function () {
        return caches.match(req).then(function (cached) {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        });
      })
  );
});
