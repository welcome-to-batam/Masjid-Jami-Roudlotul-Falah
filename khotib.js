/* Jadwal Khotib Jum'at — Masjid Jami' Roudlotul Falah
   Sumber data: Firebase `khotib` (satu entri per Jumat), kop dari `masjid/identitas`.
   Hak kelola: sekretaris, ketua_dkm, super_admin. Pengunjung hanya melihat.
   Fitur: kelompok "mendatang" vs "riwayat", penanda Jumat ini / hari ini,
   status konfirmasi, pencarian, filter tahun riwayat, cetak jadwal untuk mading.
   Tanggal dihitung pada zona WIB (Asia/Jakarta). */

import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { ref, get, push, update, remove } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const KHOTIB_ROLES = ["sekretaris", "ketua_dkm", "super_admin"];
const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const MSHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const STATUS = {
  terkonfirmasi: { label: "Terkonfirmasi", cls: "b-ok" },
  menunggu: { label: "Menunggu Konfirmasi", cls: "b-wait" },
  perubahan: { label: "Perubahan Jadwal", cls: "b-change" }
};

/* ---------- Tanggal (zona WIB) ---------- */
function jakartaYMD(d = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(d).split("-");
  return { y: Number(p[0]), m: Number(p[1]), d: Number(p[2]) };
}
function parseYMD(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return null;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function nextFriday() {
  const { y, m, d } = jakartaYMD();
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + ((5 - dt.getDay() + 7) % 7)); // 5 = Jumat
  return dt;
}
const todayKey = () => { const { y, m, d } = jakartaYMD(); return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; };
const fmtLong = ms => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric" }).format(new Date(ms));

const LS_KHOTIB = "mrf_khotib_cache";

/* ---------- State ---------- */
const state = { list: [], isAdmin: false, editingId: null, identity: {}, live: false, failed: false };
const values = obj => obj ? Object.entries(obj).map(([id, v]) => ({ id, ...v })) : [];

/* Muat salinan offline lebih dulu supaya halaman langsung tergambar, lalu data live menyusul. */
function loadCachedFirst() {
  try { state.list = JSON.parse(localStorage.getItem(LS_KHOTIB) || "[]"); }
  catch { state.list = []; }
  render();
}

async function reloadList() {
  try {
    const snap = await get(ref(db, "khotib"));
    state.list = snap && snap.exists() ? values(snap.val()) : [];
    state.live = true;
    state.failed = false;
    try { localStorage.setItem(LS_KHOTIB, JSON.stringify(state.list)); } catch (e) { /* penuh / dinonaktifkan */ }
  } catch (e) {
    console.warn("Gagal memuat jadwal khotib — memakai salinan offline", e);
    state.failed = !state.list.length;
    loadCachedFirst();
    return;
  }
  render();
}

/* ---------- Render ---------- */
function render() {
  const tk = todayKey();
  const q = $("searchInput").value.trim().toLowerCase();
  const yr = $("yearSel").value;
  const match = t => !q || `${t.khatib || ""} ${t.tema || ""} ${t.catatan || ""}`.toLowerCase().includes(q);

  const all = state.list.slice().sort((a, b) => String(a.tanggal || "").localeCompare(String(b.tanggal || "")));
  const upcoming = all.filter(t => t.tanggal >= tk);
  const past = all.filter(t => t.tanggal < tk).reverse();

  /* Kondisi awal: belum ada data & belum selesai dimuat dari Firebase */
  if (!state.list.length && !state.live) {
    const box = state.failed
      ? emptyBox("Jadwal belum dapat dimuat", "Periksa koneksi internet, lalu muat ulang halaman.")
      : `<div class="empty-box"><b>Memuat jadwal…</b></div>`;
    ["stDatang", "stConf", "stRiwayat"].forEach(id => { $(id).textContent = "—"; });
    $("upcomingList").innerHTML = box;
    $("pastList").innerHTML = "";
    $("yearSel").innerHTML = `<option value="semua">Semua tahun</option>`;
    $("adminNotice").hidden = state.isAdmin;
    return;
  }

  /* statistik */
  $("stDatang").textContent = upcoming.length;
  $("stConf").textContent = upcoming.filter(t => t.status === "terkonfirmasi").length;
  $("stRiwayat").textContent = past.length;

  /* filter tahun riwayat (pertahankan pilihan) */
  const years = [...new Set(past.map(t => String(t.tanggal || "").slice(0, 4)).filter(Boolean))].sort().reverse();
  $("yearSel").innerHTML = `<option value="semua">Semua tahun</option>` + years.map(y => `<option value="${y}">${y}</option>`).join("");
  $("yearSel").value = years.includes(yr) ? yr : "semua";

  /* kartu mendatang */
  const upcomingFiltered = upcoming.filter(match);
  $("upcomingList").innerHTML = !upcoming.length
    ? emptyBox("Belum ada jadwal mendatang", state.isAdmin
        ? "Tekan tombol <b>Tambah Jadwal</b> untuk mengisi jumat-jumat berikutnya."
        : "Jadwal akan tampil di sini setelah pengurus mempublikasikannya.")
    : (!upcomingFiltered.length
        ? emptyBox("Tidak ada jadwal mendatang yang cocok", "Coba ubah kata kunci pencarian.")
        : upcomingFiltered.map((t, i) => slotCard(t, t.tanggal === upcoming[0].tanggal, tk, false)).join(""));

  /* kartu riwayat */
  const pastFiltered = past.filter(t => ($("yearSel").value === "semua" || String(t.tanggal || "").startsWith($("yearSel").value)) && match(t));
  $("pastList").innerHTML = pastFiltered.length
    ? pastFiltered.map(t => slotCard(t, false, tk, true)).join("")
    : emptyBox(past.length ? "Tidak ada riwayat yang cocok" : "Belum ada riwayat khotib",
        past.length ? "Coba ubah kata kunci pencarian atau pilih tahun lain." : "Dokumentasi khutbah yang telah berlalu akan tercatat otomatis di sini.");

  $("adminNotice").hidden = state.isAdmin;
  fillPrint(upcoming.slice(0, 8));
}

function slotCard(t, isCurrent, tk, isPast) {
  const d = parseYMD(t.tanggal);
  const st = STATUS[t.status] || STATUS.menunggu;
  const badge = isCurrent ? (t.tanggal === tk ? "HARI INI" : "JUMAT INI") : "";
  return `<article class="slot${isCurrent ? " now" : ""}${isPast ? " old" : ""}">
    <div class="slot-date"><small>${d ? MSHORT[d.getMonth()].toUpperCase() : "—"}</small><b>${d ? d.getDate() : "?"}</b><small>${d ? d.getFullYear() : ""}</small></div>
    <div class="slot-body">
      <div class="slot-head">
        <span class="slot-name">${esc(t.khatib || "Belum ditentukan")}</span>
        ${badge ? `<span class="now-badge">${badge}</span>` : ""}
      </div>
      <div class="slot-chips">
        <span class="badge ${st.cls}">${st.label}</span>
        ${t.jam ? `<span class="meta-chip"><svg class="icon"><use href="#i-clock"/></svg>${esc(t.jam)}</span>` : ""}
      </div>
      ${t.tema ? `<div class="slot-tema"><svg class="icon"><use href="#i-book"/></svg><span><b>Tema:</b> ${esc(t.tema)}</span></div>` : ""}
      ${t.catatan ? `<div class="slot-note"><svg class="icon"><use href="#i-info"/></svg><span>${esc(t.catatan)}</span></div>` : ""}
      ${state.isAdmin ? `<div class="slot-actions">
        <button class="mini-button" data-edit="${t.id}"><svg class="icon"><use href="#i-edit"/></svg> Ubah</button>
        <button class="mini-button danger" data-del="${t.id}"><svg class="icon"><use href="#i-x"/></svg> Hapus</button>
      </div>` : ""}
    </div>
  </article>`;
}

const emptyBox = (title, sub) => `<div class="empty-box"><b>${title}</b>${sub}</div>`;

/* ---------- Cetak ---------- */
function fillPrint(rows) {
  $("printRows").innerHTML = rows.length ? rows.map((t, i) => {
    const d = parseYMD(t.tanggal);
    const st = STATUS[t.status] || STATUS.menunggu;
    const tgl = d ? `${d.getDate()} ${MSHORT[d.getMonth()]} ${d.getFullYear()}` : "—";
    return `<tr><td>${i + 1}</td><td>${tgl}</td><td>${esc(t.khatib || "—")}</td><td>${esc(t.tema || "—")}</td><td>${st.label}</td><td>${esc(t.jam || "—")}</td></tr>`;
  }).join("") : `<tr><td colspan="6" style="text-align:center">Belum ada jadwal mendatang.</td></tr>`;
}

function renderKop() {
  const id = state.identity || {};
  $("kopName").textContent = (id.nama || "MASJID JAMI' ROUDLOTUL FALAH").toUpperCase();
  $("kopAddress").textContent = id.alamat || "Campurejo, Kecamatan Panceng, Kabupaten Gresik, Jawa Timur.";
  if (id.logo) $("kopLogo").src = id.logo;
}

/* ---------- Form kelola ---------- */
function openForm(t = null) {
  state.editingId = t ? t.id : null;
  $("formTitle").textContent = t ? "Ubah Jadwal Khotib" : "Tambah Jadwal Khotib";
  $("fTanggal").value = t ? t.tanggal : (() => { const d = nextFriday(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  $("fKhatib").value = t ? (t.khatib || "") : "";
  $("fTema").value = t ? (t.tema || "") : "";
  $("fStatus").value = t ? (STATUS[t.status] ? t.status : "menunggu") : "menunggu";
  $("fJam").value = t ? (t.jam || "") : "";
  $("fCatatan").value = t ? (t.catatan || "") : "";
  $("formPanel").hidden = false;
  $("formPanel").scrollIntoView({ behavior: "smooth", block: "start" });
  $("fKhatib").focus();
}
function closeForm() { state.editingId = null; $("formPanel").hidden = true; }

async function saveForm() {
  const tanggal = $("fTanggal").value;
  const khatib = $("fKhatib").value.trim();
  if (!tanggal) { alert("Tanggal wajib diisi."); return; }
  const d = parseYMD(tanggal);
  if (d && d.getDay() !== 5 && !confirm("Tanggal itu bukan hari Jumat. Tetap simpan?")) return;
  if (!khatib) { alert("Nama khatib wajib diisi."); $("fKhatib").focus(); return; }
  const dup = state.list.find(t => t.tanggal === tanggal && t.id !== state.editingId);
  if (dup && !confirm(`Sudah ada jadwal untuk tanggal ini (${dup.khatib || "—"}). Tetap simpan?`)) return;

  const payload = {
    tanggal,
    khatib,
    tema: $("fTema").value.trim(),
    status: $("fStatus").value,
    jam: $("fJam").value.trim(),
    catatan: $("fCatatan").value.trim()
  };
  $("formSave").disabled = true;
  try {
    if (state.editingId) await update(ref(db, `khotib/${state.editingId}`), payload);
    else await push(ref(db, "khotib"), { ...payload, createdAt: Date.now() });
    closeForm();
    await reloadList();
  } catch (e) {
    console.error(e);
    alert("Gagal menyimpan jadwal. Periksa koneksi internet dan hak akses, lalu coba lagi.");
  }
  $("formSave").disabled = false;
}

async function deleteSlot(id) {
  if (!confirm("Hapus jadwal ini dari daftar?")) return;
  try {
    await remove(ref(db, `khotib/${id}`));
    await reloadList();
  } catch (e) {
    console.error(e);
    alert("Gagal menghapus jadwal. Periksa koneksi internet dan hak akses, lalu coba lagi.");
  }
}

/* ---------- Hak akses admin ---------- */
function setAdminUI(admin) {
  state.isAdmin = admin;
  $("addBtn").hidden = !admin;
  $("printBtn").hidden = !admin;
  $("adminNotice").hidden = admin;
  if (!admin) closeForm();
  render();
}

/* ---------- Inisialisasi ---------- */
async function init() {
  $("searchInput").addEventListener("input", render);
  $("yearSel").addEventListener("change", render);
  $("addBtn").addEventListener("click", () => openForm());
  $("formCancel").addEventListener("click", closeForm);
  $("formSave").addEventListener("click", saveForm);
  $("printBtn").addEventListener("click", () => window.print());
  $("listArea").addEventListener("click", e => {
    const ed = e.target.closest("[data-edit]");
    const del = e.target.closest("[data-del]");
    if (ed) { const t = state.list.find(x => x.id === ed.dataset.edit); if (t) openForm(t); }
    if (del) deleteSlot(del.dataset.del);
  });
  $("printDate").textContent = fmtLong(Date.now());

  try {
    const [idSnap] = await Promise.all([get(ref(db, "masjid/identitas")).catch(() => null)]);
    state.identity = idSnap && idSnap.exists() ? idSnap.val() : {};
  } catch (e) { console.warn(e); }
  renderKop();

  loadCachedFirst();
  reloadList();

  onAuthStateChanged(auth, async user => {
    if (!user) { setAdminUI(false); return; }
    try {
      const snap = await get(ref(db, `admins/${user.uid}`));
      const p = snap.val();
      setAdminUI(!!p && p.aktif === true && KHOTIB_ROLES.includes(p.peran || ""));
    } catch (e) { console.warn(e); setAdminUI(false); }
  });
}
init();
