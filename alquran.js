/* Al-Qur'an Digital — Masjid Jami' Roudlotul Falah
   Sumber data & audio: equran.id API v2 (gratis, tanpa kunci, terbuka untuk umat).
   Fitur: 114 surat, teks Arab + latin + terjemahan Indonesia, murottal 6 qari
   (per ayat, berurutan dengan highlight), penanda "terakhir dibaca" per perangkat.
   Teks tersimpan offline otomatis lewat Service Worker; audio mengalir saat online. */

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const API_LIST = "https://equran.id/api/v2/surat";
const API_SURAH = n => `https://equran.id/api/v2/surat/${n}`;
const QARI = {
  "01": "Abdullah Al-Juhany",
  "02": "Abdul Muhsin Al-Qasim",
  "03": "Abdurrahman as-Sudais",
  "04": "Ibrahim Al-Dossari",
  "05": "Misyari Rasyid Al-Afasi",
  "06": "Yasser Al-Dosari"
};
const LS_LAST = "mrf_quran_last";
const LS_QARI = "mrf_quran_qari";

const state = {
  list: [],          // daftar 114 surat
  cache: {},         // nomor surat -> data lengkap (biar tak unduh ulang)
  nomor: null,       // surat yang sedang dibuka (null = daftar)
  playlist: [],      // [{no, url}] audio surat aktif
  playIdx: -1,
  playing: false,
  qari: localStorage.getItem(LS_QARI) || "01",
  observer: null,
  saveTimer: null,
  lastSeenAyat: null
};

/* ---------- Routing: #/ = daftar, #/1 = surat 1, #/2/45 = surat 2 ayat 45 ---------- */
function parseHash() {
  const m = location.hash.match(/^#\/(\d{1,3})(?:\/(\d{1,4}))?/);
  if (!m) return { nomor: null, ayat: null };
  return { nomor: Math.min(114, Math.max(1, Number(m[1]))), ayat: m[2] ? Number(m[2]) : null };
}
function route() {
  const { nomor, ayat } = parseHash();
  if (nomor) openSurah(nomor, ayat); else showList();
}
window.addEventListener("hashchange", route);

/* ---------- Daftar surat ---------- */
async function loadList() {
  $("listStatus").textContent = "Memuat daftar surat…";
  try {
    const res = await fetch(API_LIST);
    if (!res.ok) throw new Error(res.status);
    const j = await res.json();
    state.list = j.data || [];
    renderGrid();
  } catch (e) {
    $("listStatus").innerHTML = `Daftar surat belum bisa dimuat. Pastikan koneksi internet aktif, lalu <button class="mini-button" id="retryList">coba lagi</button>.`;
    $("retryList").onclick = loadList;
  }
}

function renderGrid() {
  if (!state.list.length) return;
  const q = $("searchInput").value.trim().toLowerCase();
  const t = $("turunSel").value;
  const rows = state.list.filter(s =>
    (t === "semua" || s.tempatTurun === t) &&
    (!q || String(s.nomor) === q || s.namaLatin.toLowerCase().includes(q) || String(s.arti || "").toLowerCase().includes(q))
  );
  $("listStatus").textContent = `${rows.length} surat ditampilkan dari total ${state.list.length}.`;
  $("surahGrid").innerHTML = rows.map(s => `
    <button class="surah-item" data-no="${s.nomor}">
      <span class="surah-no">${s.nomor}</span>
      <span class="meta"><b>${esc(s.namaLatin)}</b><small>${esc(s.tempatTurun)} • ${s.jumlahAyat} ayat • ${esc(s.arti || "—")}</small></span>
      <span class="surah-arab">${esc(s.nama)}</span>
    </button>`).join("");
  $("surahGrid").querySelectorAll(".surah-item").forEach(btn =>
    btn.addEventListener("click", () => { location.hash = `#/${btn.dataset.no}`; }));
}

function showList() {
  stopAudio(true);
  state.nomor = null;
  disconnectObserver();
  $("listView").hidden = false;
  $("readerView").hidden = true;
  renderLastRead();
  window.scrollTo({ top: 0 });
}

/* ---------- Banner "terakhir dibaca" ---------- */
function renderLastRead() {
  const el = $("lastRead");
  try {
    const d = JSON.parse(localStorage.getItem(LS_LAST) || "null");
    if (!d || !d.nomor) { el.hidden = true; return; }
    $("lastReadInfo").textContent = `${d.namaLatin} — ayat ${d.ayat}`;
    $("lastReadGo").onclick = () => { location.hash = `#/${d.nomor}/${d.ayat}`; };
    el.hidden = false;
  } catch { el.hidden = true; }
}

/* ---------- Pembaca surat ---------- */
async function openSurah(nomor, ayatTarget) {
  stopAudio(true);
  disconnectObserver();
  state.nomor = nomor;
  state.lastSeenAyat = ayatTarget;
  window.scrollTo({ top: 0 });
  $("listView").hidden = true;
  $("readerView").hidden = false;
  $("audioBar").hidden = false;
  const status = $("readerStatus");
  const body = $("readerBody");

  if (!state.cache[nomor]) {
    status.hidden = false;
    status.textContent = "Memuat surat…";
    body.innerHTML = "";
    try {
      const res = await fetch(API_SURAH(nomor));
      if (!res.ok) throw new Error(res.status);
      const j = await res.json();
      state.cache[nomor] = j.data;
    } catch (e) {
      status.innerHTML = `Surat belum bisa dimuat. Pastikan koneksi internet aktif, lalu <button class="mini-button" id="retrySurah">coba lagi</button>.`;
      $("retrySurah").onclick = () => openSurah(nomor, ayatTarget);
      return;
    }
  }
  status.hidden = true;
  renderSurah(state.cache[nomor]);
  if (ayatTarget) scrollToAyat(ayatTarget);
  attachObserver();
}

function renderSurah(s) {
  const qariKey = QARI[state.qari] ? state.qari : "01";
  const desc = String(s.deskripsi || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const showBismillah = s.nomor !== 1 && s.nomor !== 9;
  $("prevSurah").disabled = !s.suratSebelumnya;
  $("nextSurah").disabled = !s.suratSelanjutnya;

  $("readerBody").innerHTML = `
    <div class="surah-hero">
      <div class="nama-arab">${esc(s.nama)}</div>
      <h1>Surat ${esc(s.namaLatin)}</h1>
      <div class="chips">
        <span class="chip">${esc(s.tempatTurun)}</span>
        <span class="chip">${s.jumlahAyat} ayat</span>
        <span class="chip">Arti: ${esc(s.arti || "—")}</span>
      </div>
      ${desc ? `<p class="desc">${esc(desc)}</p>` : ""}
    </div>
    <div class="qari-row no-print">
      <label>Murottal
        <select id="qariSel">${Object.entries(QARI).map(([k, v]) =>
          `<option value="${k}"${k === qariKey ? " selected" : ""}>${v}</option>`).join("")}</select>
      </label>
      <button id="playSurah" class="mini-button approve"><svg class="icon" style="width:12px;height:12px;vertical-align:-2px"><use href="#i-play"/></svg> Putar surat</button>
      <span class="hint">Ayat diputar berurutan — teks ikut ter-highlight.</span>
    </div>
    ${showBismillah ? `<div class="bismillah">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ</div>` : ""}
    ${s.ayat.map(a => `
      <article class="ayat" id="ayat-${a.nomorAyat}">
        <div class="ayat-top">
          <span class="ayat-badge">Ayat ${a.nomorAyat}</span>
          <button class="ayat-play no-print" data-ayat="${a.nomorAyat}" aria-label="Putar ayat ${a.nomorAyat}"><svg class="icon"><use href="#i-play"/></svg></button>
        </div>
        <div class="arab">${esc(a.teksArab)}</div>
        <div class="latin">${esc(a.teksLatin)}</div>
        <div class="trans">${esc(a.teksIndonesia)}</div>
      </article>`).join("")}`;

  $("qariSel").addEventListener("change", onQariChange);
  $("playSurah").addEventListener("click", () => startPlaylist(0));
  $("readerBody").querySelectorAll(".ayat-play").forEach(btn =>
    btn.addEventListener("click", () => startPlaylist(Number(btn.dataset.ayat) - 1)));
}

function scrollToAyat(n) {
  setTimeout(() => {
    const el = document.getElementById(`ayat-${n}`);
    if (el) el.scrollIntoView({ block: "center" });
  }, 250);
}

/* ---------- Murottal (per ayat, berurutan) ---------- */
const player = new Audio();
player.preload = "none";

function startPlaylist(idx) {
  const s = state.cache[state.nomor];
  if (!s) return;
  const key = QARI[state.qari] ? state.qari : "01";
  state.playlist = s.ayat
    .map(a => ({ no: a.nomorAyat, url: a.audio ? (a.audio[key] || a.audio["01"]) : null }))
    .filter(x => x.url);
  if (!state.playlist.length) return;
  playIndex(Math.min(Math.max(0, idx), state.playlist.length - 1));
}

function playIndex(i) {
  state.playIdx = i;
  const item = state.playlist[i];
  if (!item) { stopAudio(true); return; }
  player.src = item.url;
  player.play().catch(() => { $("barSub").textContent = "Ketuk tombol putar sekali lagi."; });
  state.playing = true;
  updateBar();
  highlight(i);
}

player.addEventListener("ended", () => {
  if (state.playIdx + 1 < state.playlist.length) playIndex(state.playIdx + 1);
  else stopAudio(true);
});
player.addEventListener("error", () => {
  if (state.playing) $("barSub").textContent = "Audio gagal dimuat — periksa koneksi internet.";
});

function updateBar() {
  const s = state.cache[state.nomor];
  const item = state.playlist[state.playIdx];
  $("barTitle").textContent = s && item ? `${s.namaLatin} — Ayat ${item.no}` : "—";
  $("barSub").textContent = `Murottal: ${QARI[state.qari] || ""}`;
  $("barToggle").innerHTML = `<svg class="icon"><use href="#${state.playing ? "i-pause" : "i-play"}"/></svg>`;
  $("audioBar").classList.toggle("show", state.playlist.length > 0);
  document.body.classList.toggle("bar-open", state.playlist.length > 0);
}

function highlight(i) {
  document.querySelectorAll(".ayat.playing").forEach(el => el.classList.remove("playing"));
  if (i >= 0 && state.playlist[i]) {
    const el = document.getElementById(`ayat-${state.playlist[i].no}`);
    if (el) {
      el.scrollIntoView({ block: "nearest" });
      el.classList.add("playing");
    }
  }
}

function stopAudio(hide) {
  player.pause();
  player.removeAttribute("src");
  state.playing = false;
  state.playlist = [];
  state.playIdx = -1;
  document.querySelectorAll(".ayat.playing").forEach(el => el.classList.remove("playing"));
  if (hide) {
    $("audioBar").classList.remove("show");
    document.body.classList.remove("bar-open");
  } else updateBar();
}

$("barToggle").addEventListener("click", () => {
  if (!state.playlist.length) return;
  if (player.paused) { player.play().catch(() => {}); state.playing = true; }
  else { player.pause(); state.playing = false; }
  updateBar();
});
$("barStop").addEventListener("click", () => stopAudio(true));

function onQariChange() {
  state.qari = $("qariSel").value;
  localStorage.setItem(LS_QARI, state.qari);
  const cur = state.playlist[state.playIdx];
  if (cur && !player.paused) startPlaylist(state.playlist.findIndex(x => x.no === cur.no));
}

/* ---------- Penanda "terakhir dibaca" (per perangkat, offline) ---------- */
function attachObserver() {
  disconnectObserver();
  if (!("IntersectionObserver" in window)) return;
  state.observer = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      const m = en.target.id.match(/ayat-(\d+)/);
      if (!m) return;
      state.lastSeenAyat = Number(m[1]);
      clearTimeout(state.saveTimer);
      state.saveTimer = setTimeout(saveLastRead, 1200);
    });
  }, { rootMargin: "-40% 0px -40% 0px" });
  document.querySelectorAll(".ayat").forEach(el => state.observer.observe(el));
}
function disconnectObserver() {
  if (state.observer) { state.observer.disconnect(); state.observer = null; }
  clearTimeout(state.saveTimer);
}
function saveLastRead() {
  const s = state.cache[state.nomor];
  if (!s || !state.lastSeenAyat) return;
  localStorage.setItem(LS_LAST, JSON.stringify({ nomor: s.nomor, namaLatin: s.namaLatin, ayat: state.lastSeenAyat, ts: Date.now() }));
}
window.addEventListener("pagehide", () => { saveLastRead(); stopAudio(true); });

/* ---------- Navigasi surat sebelum/berikut ---------- */
$("prevSurah").addEventListener("click", () => {
  const p = state.cache[state.nomor] && state.cache[state.nomor].suratSebelumnya;
  if (p) location.hash = `#/${p.nomor}`;
});
$("nextSurah").addEventListener("click", () => {
  const n = state.cache[state.nomor] && state.cache[state.nomor].suratSelanjutnya;
  if (n) location.hash = `#/${n.nomor}`;
});

/* ---------- Inisialisasi ---------- */
$("searchInput").addEventListener("input", renderGrid);
$("turunSel").addEventListener("change", renderGrid);
$("audioBar").hidden = false;
loadList();
renderLastRead();
route();
