// Offline cache. Bump VERSION on every deploy.
const VERSION = 'qfb-v5';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/main.js', 'js/data.js', 'js/state.js', 'js/outcome.js', 'js/models.js', 'js/battle.js', 'js/harbor.js', 'js/scout.js', 'js/ships.js', 'js/build.js', 'js/assets3d.js', 'js/pirates3d.js', 'js/thumbs.js', 'js/anim.js', 'js/orbit.js', 'js/sfx.js',
  'vendor/three.module.min.js', 'fonts/fredoka-latin-500-normal.woff2', 'fonts/fredoka-latin-700-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
