/* film_cam service worker: network first so updates pushed to GitHub show up straight away,
   cached copy when there's no signal so the app still opens offline. */
const CACHE = "filmcam-v5";
const SHELL = ["./", "index.html", "style.css", "app.js", "icon.png", "fonts/share-tech-mono.woff2", "fonts/vt323.woff2", "reel/", "reel/reel.css", "reel/reel.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;   // lab calls go straight out
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
