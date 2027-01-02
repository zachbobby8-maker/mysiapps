// Keeps a copy of SI Player on the device so it opens with no signal.
// The network always comes first, so new versions arrive on the next visit.
const CACHE = 'mysiplayer-v10-standalone-home';
const FILES = [
  './', './index.html', './app.css', './boot.js', './app.js', './learning_cloud.js', './routine.js', './account.js', './store.js', './catalog.js', './dial.js', './how.js', './words.js', './config.js',
  './privacy.html', './page.js', './site.webmanifest', './icon.svg', './icon-192.png',
  // Shared with the BraidMesh site (see vercel.json)
  './i18n.js', './runtime_storage.js', './player_runtime.js', './player_brain.js', './player_ask.js', './player_extras.js', './player_delivery.js', './player_cloud.js', './si_passport.js', './model_intelligence.js',
  './si_core.js', './si_kind.js', './si_sources.js', './sil_engine.js', './sil_lang.js', './foundry_data.js', './foundry_feed.js', './locales/en.json',
];
const FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(FILES.map((f) => cache.add(new Request(f, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('mysiplayer-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

const plain = (address) => { const u = new URL(address); u.search = ''; u.hash = ''; return u.href; };

async function fontFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone()).catch(() => {});
  return response;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const key = plain(request.url);
  const network = fetch(request).then((r) => { if (r.ok && r.type === 'basic') cache.put(key, r.clone()).catch(() => {}); return r; });
  try {
    const first = await Promise.race([network, new Promise((resolve) => { setTimeout(resolve, 6000); })]);
    return first || (await cache.match(key)) || (await network);
  } catch {
    return (await cache.match(key)) || (request.mode === 'navigate' && (await cache.match(plain(new URL('./', self.location.href).href)))) || new Response('Offline', { status: 503 });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (FONTS.includes(url.hostname)) event.respondWith(fontFirst(request));
  else if (url.origin === self.location.origin && !url.pathname.startsWith('/api/')) event.respondWith(networkFirst(request));
});
