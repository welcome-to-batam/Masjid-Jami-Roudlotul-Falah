/* Masjid Jami' Roudlotul Falah — Campurejo Panceng Gresik
   Peningkatan: jadwal sholat otomatis (API Aladhan metode Kemenag),
   cache data offline (localStorage), skeleton pemuatan,
   empty state berpanduan, lightbox galeri, scroll-spy navigasi. */

import { db } from "./firebase-config.js";
import { ref, get } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

const $ = (id) => document.getElementById(id);
const rupiah = (n) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(n) || 0);
const safe = (v = "") => String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const icon = (name, cls = "icon") => `<svg class="${cls}" aria-hidden="true"><use href="#${name}"/></svg>`;
const paths = ["pengurus", "kegiatan", "kajian", "berita", "pelayanan", "galeri"];

/* ---------- Konfigurasi jadwal sholat ---------- */
const MOSQUE = { lat: -6.887, lon: 112.447, tz: "Asia/Jakarta" };
const PRAYERS = [
  { key: "Imsak",  label: "Imsak",  icon: "i-moon",     next: false },
  { key: "Fajr",   label: "Subuh",  icon: "i-sunrise",  next: true },
  { key: "Sunrise",label: "Terbit", icon: "i-sun",      next: false },
  { key: "Dhuhr",  label: "Dzuhur", icon: "i-sun",      next: true },
  { key: "Asr",    label: "Ashar",  icon: "i-sun",      next: true },
  { key: "Maghrib",label: "Maghrib",icon: "i-sunset",   next: true },
  { key: "Isha",   label: "Isya",   icon: "i-moonstar", next: true },
];

const CACHE_KEY = "mrf_cache_v2";

/* ---------- Util ---------- */
function values(obj) { return obj ? Object.entries(obj).map(([id, v]) => ({ id, ...v })) : []; }
function toMinutes(hhmm) { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; }
function jakartaNow() {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: MOSQUE.tz, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(new Date());
  const get = t => Number(p.find(x => x.type === t).value);
  return { h: get("hour"), m: get("minute"), s: get("second") };
}

/* ---------- Skeleton pemuatan ---------- */
function renderSkeletons() {
  for (const p of paths) { const el = $(p + "List"); if (el) el.innerHTML = `<div class="skeleton"><div class="sk-photo"></div><div class="sk-lines"><div class="sk-line w60"></div><div class="sk-line w85"></div></div></div>`; }
  const fl = $("financeList"); if (fl) fl.innerHTML = `<div class="skeleton"><div class="sk-lines" style="padding-top:20px"><div class="sk-line w60"></div><div class="sk-line w85"></div></div></div>`;
  const pg = $("prayerGrid"); if (pg) pg.innerHTML = PRAYERS.map(() => `<div class="prayer-item sholat-skeleton"><small>${""}</small><strong>&nbsp;</strong></div>`).join("");
}

/* ---------- Kartu & empty state ---------- */
const EMPTY_META = {
  pengurus:  { icon: "i-users",     title: "Data pengurus belum tersedia",        hint: "Struktur pengurus DKM akan tampil di sini setelah diisi pengurus melalui Panel Admin." },
  kegiatan:  { icon: "i-calendar",  title: "Belum ada kegiatan yang dipublikasikan", hint: "Agenda kegiatan masjid akan muncul di sini setelah ditambahkan pengurus." },
  kajian:    { icon: "i-book",      title: "Jadwal kajian belum tersedia",         hint: "Jadwal dan materi kajian Islam akan tampil di sini." },
  berita:    { icon: "i-megaphone", title: "Belum ada berita atau pengumuman",     hint: "Informasi terbaru dari pengurus masjid akan muncul di sini." },
  pelayanan: { icon: "i-handshake", title: "Informasi layanan belum tersedia",     hint: "Layanan jamaah (aqiqah, pengurusan jenazah, dll.) akan tampil di sini." },
  galeri:    { icon: "i-camera",    title: "Foto kegiatan belum tersedia",         hint: "Dokumentasi kegiatan masjid akan tampil di sini." },
  finance:   { icon: "i-wallet",    title: "Belum ada transaksi yang disetujui",   hint: "Rincian pemasukan dan pengeluaran yang telah disetujui akan tampil di sini." },
};
function emptyState(meta) {
  return `<p class="empty"><span class="empty-ico">${icon(meta.icon)}</span><b>${meta.title}</b><small>${meta.hint}</small></p>`;
}
function renderCards(target, items, meta) {
  const el = $(target); if (!el) return;
  if (!items.length) { el.innerHTML = emptyState(meta); return; }
  el.innerHTML = items.map(x => `<article class="data-card">
    ${x.foto ? `<img class="card-photo" src="${safe(x.foto)}" alt="${safe(x.judul || x.nama || "Foto")}" loading="lazy">` : ""}
    <div class="card-body">
      ${x.tanggal ? `<small class="date">${safe(x.tanggal)}</small>` : ""}
      <h3>${safe(x.judul || x.nama || "Informasi")}</h3>
      ${x.jabatan ? `<b class="role">${safe(x.jabatan)}</b>` : ""}
      <p>${safe(x.deskripsi || x.keterangan || "")}</p>
      ${x.lokasi ? `<small class="loc">${icon("i-map-pin")} ${safe(x.lokasi)}</small>` : ""}
    </div></article>`).join("");
}

/* ---------- Cache offline ---------- */
function saveCache(payload) { try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ...payload, ts: Date.now() })); } catch (e) {} }
function loadCache() { try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (e) { return null; } }

function renderIdentity(identity) {
  if (!identity) return;
  if (identity.nama) document.title = identity.nama;
  if (identity.logo && $("headerLogo")) $("headerLogo").src = identity.logo;
  if (identity.banner && $("heroBanner")) $("heroBanner").src = identity.banner;
  if (identity.alamat) $("addressText").textContent = identity.alamat;
  if (identity.maps) $("mapLink").href = identity.maps;
  if (identity.profil) {
    const pc = $("profilContent");
    pc.innerHTML = String(identity.profil).split(/\n+/).map(t => `<p>${safe(t.trim())}</p>`).join("");
  }
}
function renderAll(data) {
  renderIdentity(data.identity);
  renderCards("pengurusList", data.sections.pengurus, EMPTY_META.pengurus);
  renderCards("kegiatanList", data.sections.kegiatan, EMPTY_META.kegiatan);
  renderCards("kajianList", data.sections.kajian, EMPTY_META.kajian);
  renderCards("beritaList", data.sections.berita, EMPTY_META.berita);
  renderCards("pelayananList", data.sections.pelayanan, EMPTY_META.pelayanan);
  renderCards("galeriList", data.sections.galeri, EMPTY_META.galeri);
  const tx = data.finance.tx;
  $("incomeTotal").textContent = rupiah(data.finance.income);
  $("expenseTotal").textContent = rupiah(data.finance.expense);
  $("balanceTotal").textContent = rupiah(data.finance.income - data.finance.expense);
  renderCards("financeList", tx.slice(0, 8).map(t => ({ ...t, judul: t.judul || t.keterangan, deskripsi: `${t.jenis === "pemasukan" ? "Pemasukan" : "Pengeluaran"} • ${rupiah(t.nominal)}` })), EMPTY_META.finance);
}

/* ---------- Pembacaan Firebase ---------- */
async function read(path) {
  try { const s = await get(ref(db, path)); return s.exists() ? s.val() : null; }
  catch (e) { console.warn("Gagal membaca", path, e); return null; }
}
async function fetchAll() {
  const identity = await read("masjid/identitas");
  const results = await Promise.all(paths.map(p => read(p)));
  const sections = {};
  paths.forEach((p, i) => {
    sections[p] = values(results[i])
      .filter(x => x.publikasi !== "draft" && x.status !== "draft")
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  });
  const txAll = values(await read("keuangan")).filter(x => x.status === "disetujui");
  let income = 0, expense = 0;
  txAll.forEach(t => { if (t.jenis === "pemasukan") income += Number(t.nominal || 0); else if (t.jenis === "pengeluaran") expense += Number(t.nominal || 0); });
  const tx = txAll.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return { identity, sections, finance: { tx, income, expense } };
}

/* ---------- Jadwal sholat ---------- */
function prayerCacheKey(d) {
  const dd = String(d.getDate()).padStart(2, "0"), mm = String(d.getMonth() + 1).padStart(2, "0");
  return `mrf_prayer_${d.getFullYear()}-${mm}-${dd}`;
}
function savePrayerCache(timings, hijri) { try { localStorage.setItem(prayerCacheKey(new Date()), JSON.stringify({ timings, hijri, ts: Date.now() })); } catch (e) {} }
function loadPrayerCache() { try { return JSON.parse(localStorage.getItem(prayerCacheKey(new Date())) || "null"); } catch (e) { return null; } }

function drawPrayer(timings) {
  const grid = $("prayerGrid");
  grid.innerHTML = PRAYERS.map(p => `
    <div class="prayer-item" data-key="${p.key}">
      ${icon(p.icon)}
      <small>${p.label}</small>
      <strong>${timings[p.key] || "—"}</strong>
    </div>`).join("");
}
let countdownTimer = null;
function startCountdown(timings) {
  const upcoming = PRAYERS.filter(p => p.next && timings[p.key]);
  if (!upcoming.length) return;
  $("prayerNextBox").hidden = false;
  clearInterval(countdownTimer);
  const tick = () => {
    const now = jakartaNow();
    const nowMin = now.h * 60 + now.m + now.s / 60;
    let next = upcoming.find(p => toMinutes(timings[p.key]) > nowMin);
    let diffMin;
    if (next) diffMin = toMinutes(timings[next.key]) - nowMin;
    else { next = upcoming[0]; diffMin = toMinutes(timings[next.key]) + 1440 - nowMin; } // menuju Subuh esok
    const total = Math.max(0, Math.round(diffMin * 60));
    const hh = String(Math.floor(total / 3600)).padStart(2, "0");
    const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
    const ss = String(total % 60).padStart(2, "0");
    $("nextPrayerName").textContent = next.label;
    $("nextPrayerCountdown").textContent = `${hh}:${mm}:${ss}`;
    $("nextPrayerTime").textContent = `pukul ${timings[next.key]} WIB`;
    document.querySelectorAll(".prayer-item").forEach(el => el.classList.toggle("active", el.dataset.key === next.key));
  };
  tick();
  countdownTimer = setInterval(tick, 1000);
}
async function initPrayer() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, "0"), mm = String(d.getMonth() + 1).padStart(2, "0");
  const url = `https://api.aladhan.com/v1/timings/${dd}-${mm}-${d.getFullYear()}?latitude=${MOSQUE.lat}&longitude=${MOSQUE.lon}&method=20`;
  let ok = false;
  try {
    const res = await fetch(url);
    const json = await res.json();
    if (json.code === 200 && json.data?.timings) {
      const t = json.data.timings;
      const clean = {};
      PRAYERS.forEach(p => clean[p.key] = t[p.key] || "—");
      const h = json.data.date.hijri;
      const hijri = `${h.day} ${h.month.id || h.month.en} ${h.year} H`;
      drawPrayer(clean);
      startCountdown(clean);
      $("prayerDate").textContent = d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      $("prayerHijri").textContent = hijri;
      $("prayerFallback").hidden = true;
      savePrayerCache(clean, hijri);
      ok = true;
    }
  } catch (e) { console.warn("Jadwal sholat gagal dimuat", e); }
  if (!ok) {
    const cached = loadPrayerCache();
    if (cached) {
      drawPrayer(cached.timings);
      startCountdown(cached.timings);
      $("prayerDate").textContent = d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      $("prayerHijri").textContent = cached.hijri || "";
    } else {
      $("prayerGrid").innerHTML = "";
      $("prayerFallback").hidden = false;
    }
  }
}

/* ---------- Lightbox galeri ---------- */
function initLightbox() {
  const lb = $("lightbox"), img = $("lightboxImg");
  document.addEventListener("click", e => {
    const photo = e.target.closest(".card-photo");
    if (photo) { img.src = photo.src; lb.classList.add("open"); return; }
    if (e.target.closest("#lightboxClose") || e.target === lb) lb.classList.remove("open");
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") lb.classList.remove("open"); });
}

/* ---------- Offline / online ---------- */
function initOffline() {
  const pill = $("offlinePill");
  const update = () => pill.classList.toggle("show", !navigator.onLine);
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
  update();
}

/* ---------- Scroll: nav aktif & tombol ke atas ---------- */
function initScroll() {
  const links = [...document.querySelectorAll(".bottom-nav a")];
  const setActive = (spy) => links.forEach(a => a.classList.toggle("active", a.dataset.spy === spy));
  const map = [["sholat", "sholat"], ["kegiatan", "kegiatan"], ["keuangan", "keuangan"], ["kontak", "lainnya"]];
  const obs = new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) { const hit = map.find(m => m[0] === en.target.id); if (hit) setActive(hit[1]); } });
  }, { rootMargin: "-45% 0px -50% 0px" });
  map.forEach(([id]) => { const el = document.getElementById(id); if (el) obs.observe(el); });
  window.addEventListener("scroll", () => {
    if (window.scrollY < 300) { setActive("beranda"); $("toTop").classList.toggle("show", false); }
    else $("toTop").classList.toggle("show", true);
  }, { passive: true });
  $("toTop").addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
}

/* ---------- Animasi muncul ---------- */
function initReveal() {
  const els = document.querySelectorAll("main > .section, .prayer-wrap");
  els.forEach(el => el.classList.add("reveal"));
  const obs = new IntersectionObserver(entries => entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add("in"); obs.unobserve(en.target); } }), { threshold: 0.08 });
  els.forEach(el => obs.observe(el));
}

/* ---------- Inisialisasi ---------- */
async function init() {
  renderSkeletons();
  initPrayer();
  initLightbox();
  initOffline();
  initScroll();
  initReveal();

  const cached = loadCache();
  if (cached) {
    renderAll(cached);
    if (!navigator.onLine) $("prayerDate").textContent = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }
  try {
    const fresh = await fetchAll();
    renderAll(fresh);
    saveCache(fresh);
  } catch (e) {
    console.warn("Gagal memuat data", e);
    if (!cached) {
      renderAll({ identity: null, sections: Object.fromEntries(paths.map(p => [p, []])), finance: { tx: [], income: 0, expense: 0 } });
    }
  }
}
init();

if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(console.warn));
