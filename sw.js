const CACHE = 'zhuul-avatar-v0.1';
const FILES = ['./', 'index.html', 'style.css', 'manifest.json', 'lib/three.module.js', 'js/core.js', 'js/audio.js', 'js/art.js', 'js/world.js', 'js/fx.js', 'js/actors.js', 'js/powers.js', 'js/input.js', 'js/hud.js', 'js/main.js', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => { if (e.request.method !== 'GET') return; e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }))); });
