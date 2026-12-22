/* Service Worker — Masjid Jami' Roudlotul Falah
   Strategi:
   - Navigasi halaman : network-first, fallback cache, fallback offline.html
   - Aset same-origin : stale-while-revalidate (respons instan + pembaruan di latar)
   - Font Google & API Aladhan : stale-while-revalidate (URL Aladhan berubah tiap hari,
     sehingga cache per tanggal tetap segar)
   - Firebase Realtime Database : tidak disentuh (WebSocket/XHR langsung ke jaringan) */

const CACHE_NAME = "masjid-roudlotul-falah-v13";
const CORE = [
  "./",
  "./index.html",
  "./offline.html",
  "./login.html",
  "./admin.html",
  "./keuangan.html",
  "./keuangan.js?v=9",
  "./khotib.html",
  "./khotib.js?v=10",
  "./alquran.html",
  "./alquran.js?v=10",
  "./donasi.html",
  "./donasi.js?v=10",
  "./style.css?v=9",
  "./app.js?v=12",
  "./admin.js?v=10",
  "./login.js?v=9",
  "./firebase-config.js",
  "./manifest.json",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/icon-maskable-192.png",
  "./assets/icon-maskable-512.png",
  "./assets/apple-touch-icon.png",
  "./assets/banner.jpg"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const CACHEABLE_CROSS_ORIGIN = ["fonts.googleapis.com", "fonts.gstatic.com", "api.aladhan.com", "equran.id"];

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Firebase & host lain yang tidak aman di-cache: teruskan langsung ke jaringan
  if (url.origin !== location.origin && !CACHEABLE_CROSS_ORIGIN.includes(url.hostname)) return;

  // Navigasi halaman: utamakan jaringan agar konten selalu terbaru
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          return cached || caches.match("./offline.html");
        })
    );
    return;
  }

  // Aset: stale-while-revalidate
  e.respondWith(
    caches.match(req).then(cached => {
      const refresh = fetch(req)
        .then(res => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || refresh;
    })
  );
});
