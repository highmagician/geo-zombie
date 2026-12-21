const CACHE_NAME = "geo-zombie-raid-v29";
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./test/raid-map.html",
  "./test/raid-house.html",
  "./test/raid-store.html",
  "./test/raid-office.html",
  "./test/convenience-store-raid.html",
  "./test/suburban-house-raid.html",
  "./test/icons/icon-192.png",
  "./test/icons/icon-512.png",
  "./test/lib/GLTFLoader.js",
  "./test/lib/SkeletonUtils.js",
  "./test/models/zombie-rigged.glb",
  "./test/models/player-arm.glb",
  "./test/audio/behind_the_shelf.mp3",
  "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-First with Cache Fallback so GitHub Pages updates always load fresh when online.
// Revalidate HTML navigations with cache: "no-cache" so play/index.html never points to
// deleted hashed Angular bundles after a deploy.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const isNav = event.request.mode === "navigate" ||
    (event.request.destination === "document") ||
    event.request.url.endsWith(".html");
  const fetchPromise = isNav
    ? fetch(event.request, { cache: "no-cache" })
    : fetch(event.request);
  event.respondWith(
    fetchPromise
      .then((response) => {
        if (response && response.ok && (response.type === "basic" || response.type === "cors")) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
