// Service worker do CaoPlay: cache do shell do app, nunca dos streams de mídia.

const VERSION = 'caoplay-v8';
const SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/m3u.js',
  './js/player.js',
  './js/store.js',
  './js/icons.js',
  './js/cao.js',
  './js/collections.js',
  './js/events.js',
  './js/broadcasts.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-180.png',
  './icons/logo.png',
  './icons/logo-cp.svg',
  './icons/qr.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // CDN e streams ficam fora do cache

  // Network-first: atualizações aparecem no próximo carregamento; o cache é só
  // a reserva para quando estiver offline.
  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        caches.open(VERSION).then((cache) => cache.put(request, copy));
        return response;
      })
      .catch(() => caches.match(request)),
  );
});
