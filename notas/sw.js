/**
 * UniNotas — Network-First Service Worker for Offline Read-Only Access
 * Online: revalidates fresh files from GitHub Pages (cache: 'no-cache') & updates cache.
 * Offline: falls back to cached static app shell so the device's offline copy opens cleanly.
 * Never caches Firebase Auth / Firestore requests (cloud always stays live).
 */
const CACHE_NAME = 'uninotas-shell-v12';
const SHELL_ASSETS = [
  './',
  './index.html',
  './favicon.svg?v=11',
  './styles.css?v=11',
  './js/firebase-config.js?v=11',
  './js/defaultData.js?v=11',
  './js/engine.js?v=11',
  './js/charts.js?v=11',
  './js/excel-importer.js?v=11',
  './js/firebase-service.js?v=11',
  './js/app.js?v=11'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) {
        return Promise.all(
          SHELL_ASSETS.map(function (asset) {
            return fetch(asset, { cache: 'no-cache' })
              .then(function (res) {
                if (res && res.status === 200) return cache.put(asset, res);
              })
              .catch(function () {});
          })
        );
      })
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
  // Only handle same-origin static files (empty query or ?v= cache-buster); never intercept Firebase / Google APIs
  if (url.origin !== self.location.origin) return;
  if (url.search && !/^\?v=[a-zA-Z0-9._-]+$/.test(url.search)) return;

  event.respondWith(
    fetch(req, { cache: 'no-cache' })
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
