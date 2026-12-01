// Offline cache. Bump VERSION on every deploy.
const VERSION = 'qfb-v15';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/ui.css',
  'js/main.js', 'js/data.js', 'js/state.js', 'js/outcome.js', 'js/models.js', 'js/battle.js', 'js/harbor.js', 'js/scout.js', 'js/ships.js', 'js/build.js', 'js/assets3d.js', 'js/pirates3d.js', 'js/thumbs.js', 'js/anim.js', 'js/icons.js', 'js/tip.js', 'js/tutorial.js', 'js/nav.js', 'js/logo.js', 'js/orbit.js', 'js/sfx.js',
  'vendor/three.module.min.js', 'fonts/fredoka-latin-500-normal.woff2', 'fonts/fredoka-latin-700-normal.woff2', 'fonts/pirata-one-latin-400-normal.woff2', 'fonts/rum-raisin-latin-400-normal.woff2',
  'icons/logo.png', 'icons/chest.webp', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
