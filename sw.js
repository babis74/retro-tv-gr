/* RETRO TV ΕΛΛΑΔΑ - service worker: πρώτα δίκτυο, αλλιώς αποθηκευμένο αντίγραφο (ώστε να ανοίγει και χωρίς server) */
const CACHE = 'rtv-gr-v1';
const SHELL = ['index.html', 'themes.html', 'style.css', 'app.js', 'config.js', 'rtv-core.js', 'rtv-skin.js', 'rtv-themes.js',
  'greek.json', 'bumpers.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon.svg',
  'theme-vhs.html', 'theme-pocket-crt.html', 'theme-cleartech.html', 'theme-space-age.html', 'theme-neon-tower.html', 'theme-studio-crt.html'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const key = url.origin + url.pathname;
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    }).catch(() => caches.match(key).then(r => r || caches.match(url.origin + '/index.html')))
  );
});
