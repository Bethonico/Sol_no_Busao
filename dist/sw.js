const scope = new URL(self.registration.scope);
const namespace = 'sol-no-busao:' + scope.pathname + ':';
const cacheName = namespace + 'v1';
const shell = [
  './index.html', './style.css', './app.mjs', './install.mjs', './solar.mjs', './schedule.mjs',
  './sun.mjs', './bus-art.mjs', './avatars.mjs', './stop-picker.mjs', './trip-map.mjs',
  './catalog.json', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  './fonts/atkinson.woff2', './fonts/barlow-bold.woff2',
  './routes/metro-7710.json', './routes/metro-7710-volta.json',
  './vendor/leaflet/leaflet.js', './vendor/leaflet/leaflet.css'
].map(path => new URL(path, scope).href);
const shellFiles = new Set(shell);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    shell.map(url => new Request(url, {cache: 'reload'}))
  )));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(namespace) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

async function networkFirst(request, key) {
  const cache = await caches.open(cacheName);
  let response;
  try {
    response = await fetch(request);
    if (response.ok) {
      try { await cache.put(key, response.clone()); } catch {}
      return response;
    }
  } catch {}
  return (await cache.match(key)) ?? response ?? new Response('Sem conexão', {status: 503});
}

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const localPath = url.pathname.slice(scope.pathname.length);
  if (request.mode === 'navigate' && (localPath === '' || localPath === 'index.html')) {
    event.respondWith(networkFirst(request, new URL('./index.html', scope).href));
  } else if (shellFiles.has(url.href) || /^routes\/[\w-]+\.json$/.test(localPath)) {
    event.respondWith(networkFirst(request, url.href));
  }
});
