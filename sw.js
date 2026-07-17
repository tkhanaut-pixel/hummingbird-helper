/* ============================================
   蜂鸟接单助手 - Service Worker
   离线基础缓存
   ============================================ */

var CACHE_NAME = 'hummingbird-v1';
var PRECACHE_URLS = [
  '/',
  '/index.html',
  '/css/style.css',
  '/js/config.js',
  '/js/store.js',
  '/js/order.js',
  '/js/router.js',
  '/js/ui.js',
  '/js/app.js',
  '/data/demo_data.json',
  '/manifest.webmanifest'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(PRECACHE_URLS);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(
        names.filter(function (name) { return name !== CACHE_NAME; })
          .map(function (name) { return caches.delete(name); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then(function (cached) {
      var fetched = fetch(event.request).then(function (response) {
        if (response && response.status === 200) {
          var clone = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(event.request, clone);
          });
        }
        return response;
      }).catch(function () {
        return cached || new Response('Offline', { status: 503 });
      });
      return cached || fetched;
    })
  );
});
