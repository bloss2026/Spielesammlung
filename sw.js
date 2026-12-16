const CACHE_NAME = 'boardgame-hub-pwa-v103';
const ASSET_PATHS = [
  './',
  './index.html',
  './styles.css',
  './blackjack.css',
  './app.js',
  './icon.svg',
  './three.min.js',
  './madn3d.js',
  './pacman.js',
  './Solitär.html',
  './Solitär.css',
  './Solitär.js',
  './TicTacToe.html',
  './TicTacToe.css',
  './TicTacToe.js',
  './Pacman.html',
  './Pacman.css',
  './Skat.html',
  './Skat.css',
  './Skat.js',
  './SkatEngine.js',
  './manifest.json',
];
const ASSETS = ASSET_PATHS.map(path =>
  new Request(new URL(path, self.registration.scope), { cache: 'reload' })
);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ),
    self.clients.claim()
  ]));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (url.hostname.includes('supabase.co') || event.request.method !== 'GET') {
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request).then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      }).catch(() => caches.match(event.request))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      return (
        cached ||
        fetch(event.request).then((response) => {
          if (response && response.status === 200 && url.origin === self.location.origin) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        }).catch(() => cached)
      );
    })
  );
});
