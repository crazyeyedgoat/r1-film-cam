/* DATAVORE — sw.js (owner: CODE). Offline after the first load, for the web/iPhone edition only.
 * Registered by src/platform.js in 'web' mode only: never on the G1 (goat_os) and never inside the Android app.
 * Scope = this folder (…/codebeastz/), so goat_os and film cam pages are never touched.
 *
 * Install: precache index.html plus every <script src> it lists (so the list follows GUI's index.html automatically),
 *          the barcode worker + decoder, fonts, manifest and icons.
 * Fetch (same-origin GET only):
 *   pages, .js, .json, .webmanifest → network first (3.5 s timeout), cache fallback → updates arrive on the next load
 *   images / fonts / everything else → cache first, refreshed in the background
 * Bump VERSION to drop old caches.
 */
var VERSION = 'datavore-v1';
var EXTRA = [
  './', 'index.html', 'manifest.webmanifest', 'src/reader.worker.js', 'vendor/zxing-library-0.21.3.min.js',
  'ui/fonts/vt323.woff2', 'ui/fonts/share-tech-mono.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (cache) {
    return fetch('index.html', { cache: 'no-cache' }).then(function (r) { return r.text(); }).then(function (html) {
      var urls = EXTRA.slice(), re = /<script[^>]+src=["']([^"']+)["']/g, m;
      while ((m = re.exec(html))) if (!/^(https?:)?\/\//.test(m[1])) urls.push(m[1]);
      // add one by one: a single missing file must not abort the whole install
      return Promise.all(urls.map(function (u) { return cache.add(new Request(u, { cache: 'no-cache' })).catch(function () { }); }));
    }).catch(function () { return Promise.all(EXTRA.map(function (u) { return cache.add(u).catch(function () { }); })); });
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('datavore-') === 0 && k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function networkFirst(req) {
  return caches.open(VERSION).then(function (cache) {
    var net = fetch(req).then(function (res) { if (res && res.ok) cache.put(req, res.clone()); return res; });
    var timeout = new Promise(function (resolve) { setTimeout(resolve, 3500); });
    return Promise.race([net.catch(function () { return null; }), timeout]).then(function (res) {
      if (res) return res;
      return cache.match(req, { ignoreSearch: req.mode === 'navigate' }).then(function (hit) {
        return hit || net.catch(function () { return cache.match('index.html'); });
      });
    });
  });
}
function cacheFirst(req) {
  return caches.open(VERSION).then(function (cache) {
    return cache.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) { if (res && res.ok) cache.put(req, res.clone()); return res; });
      if (hit) { net.catch(function () { }); return hit; }
      return net;
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                       // never touch other hosts (lab, Kuro, CDNs)
  if (url.pathname.indexOf(new URL(self.registration.scope).pathname) !== 0) return;
  if (req.mode === 'navigate' || /\.(js|json|webmanifest|html)$/.test(url.pathname) || url.pathname.slice(-1) === '/') e.respondWith(networkFirst(req));
  else e.respondWith(cacheFirst(req));
});
