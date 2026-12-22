/* Donasi & Infak — Masjid Jami' Roudlotul Falah
   Sumber data:
   - donasi/rekening : daftar rekening & QRIS resmi (dikelola pengurus via Panel Admin)
   - donasi/settings : nomor WhatsApp untuk konfirmasi (opsional)
   - donasi/masuk    : laporan donasi dari jamaah (ditulis tanpa login, diverifikasi bendahara)
   - donasi/status   : status tiap laporan (menunggu/terverifikasi/ditolak) — dibaca publik,
                       ditulis bendahara. Riwayat di perangkat berubah otomatis & langsung.
   - donasi/terbit   : donasi terverifikasi yang tampil publik di hasil-donasi.html
   Riwayat laporan tersimpan lokal (localStorage) sebagai bukti pengiriman di perangkat. */

import { db } from "./firebase-config.js";
import { ref, get, push, set, onValue } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rupiah = n => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(n) || 0);
const icon = n => `<svg class="icon"><use href="#${n}"/></svg>`;

const LS_RIWAYAT = "mrf_donasi_riwayat";
const LS_BANK = "mrf_donasi_bank";

const state = { rekening: [], settings: {}, statuses: {}, shown: false, bukti: "", buktiName: "", sending: false };

function normalizeWa(v) { let d = String(v || "").replace(/\D/g, ""); if (d.startsWith("0")) d = "62" + d.slice(1); return d; }

/* ---------- Riwayat laporan (lokal) ---------- */
function readRiwayat() { try { return JSON.parse(localStorage.getItem(LS_RIWAYAT) || "[]"); } catch { return []; } }
function statusBadge(id) {
  const st = state.statuses[id]?.status;
  if (st === "terverifikasi") return `<span class="rw-badge ok">${icon("i-check")} Terverifikasi</span>`;
  if (st === "ditolak") return `<span class="rw-badge tolak">${icon("i-x")} Tidak dapat diproses</span>`;
  return `<span class="rw-badge">${icon("i-clock")} Menunggu verifikasi</span>`;
}
function renderRiwayat() {
  const list = readRiwayat();
  const panel = $("riwayatPanel"), box = $("riwayatList"), clear = $("riwayatClear");
  if (!list.length) { panel.hidden = true; return; }
  panel.hidden = false;
  clear.hidden = false;
  box.innerHTML = list.slice(0, 8).map(r => `
    <div class="rw-row">
      <div>
        <b>${rupiah(r.nominal)}</b>
        <small>${esc(r.nama)}${r.almarhum ? ` • atas nama almarhum/ah ${esc(r.almarhum)}` : ""} • ${new Date(r.at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</small>
      </div>
      ${statusBadge(r.id)}
    </div>`).join("");
}
/* Status diperbarui otomatis & langsung ketika bendahara memverifikasi di Panel Admin */
onValue(ref(db, "donasi/status"),
  snap => { state.statuses = snap.exists() ? snap.val() : {}; renderRiwayat(); },
  err => console.warn("Sinkron status donasi tidak tersedia (butuh internet / aturan Firebase):", err?.message || err)
);
$("riwayatClear").onclick = () => {
  if (!confirm("Hapus riwayat laporan donasi di perangkat ini?")) return;
  localStorage.removeItem(LS_RIWAYAT);
  renderRiwayat();
};

/* ---------- Rekening & QRIS ---------- */
function applyWaLinks() {
  const wa = normalizeWa(state.settings.wa || "");
  const help = $("formWaHelp");
  if (wa) {
    help.hidden = false;
    help.href = `https://wa.me/${wa}?text=${encodeURIComponent("Assalamualaikum, saya ingin bertanya tentang donasi untuk Masjid Jami' Roudlotul Falah.")}`;
  } else help.hidden = true;
}

function renderBank() {
  const box = $("bankArea"), toggle = $("bankToggle");
  applyWaLinks();
  if (!state.rekening.length) {
    toggle.hidden = true;
    box.innerHTML = `<div class="empty-box">${icon("i-wallet")}<b>Rekening donasi belum dipasang</b><small>Pengurus dapat memasangnya melalui Panel Admin → Donasi. Sementara ini donasi dapat diserahkan langsung ke kotak amal masjid.</small></div>`;
    return;
  }
  toggle.hidden = false;
  toggle.innerHTML = state.shown ? `${icon("i-eye-off")} Sembunyikan Rekening` : `${icon("i-eye")} Tampilkan Rekening &amp; QR`;
  if (!state.shown) {
    box.innerHTML = `<div class="bank-hidden">${icon("i-eye")} Rekening resmi disembunyikan demi keamanan. Ketuk tombol di atas untuk menampilkan nomor rekening dan QR.</div>`;
    return;
  }
  box.innerHTML = `<div class="bank-list">` + state.rekening.map(r => `
    <div class="bank-card">
      <div class="bank-top">
        <span class="bank-chip">${esc(r.bank)}</span>
        <b class="bank-atas">a.n. ${esc(r.atasNama)}</b>
      </div>
      <div class="bank-num-row">
        <code class="bank-num">${esc(r.nomor)}</code>
        <button class="copy-btn" type="button" data-copy="${esc(r.nomor)}">${icon("i-copy")} Salin</button>
      </div>
      ${r.qr ? `<div class="bank-qr"><img src="${esc(r.qr)}" alt="QR ${esc(r.bank)}"><small>Scan QR ${esc(r.bank)}<br>dengan aplikasi mobile banking / e-wallet</small></div>` : ""}
    </div>`).join("") + `</div>
    <div class="fraud-note">${icon("i-info")} <span><b>Waspadai penipuan!</b> Rekening resmi masjid hanya yang tercantum di halaman ini. Nomor rekening tidak berubah tanpa pengumuman resmi pengurus. Waspadai rekening milik pribadi yang mengatasnamakan masjid.</span></div>`;
  box.querySelectorAll("[data-copy]").forEach(b => b.onclick = () => copyText(b.dataset.copy, b));
}

async function copyText(text, btn) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; }
  catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      ok = document.execCommand("copy");
      ta.remove();
    } catch { ok = false; }
  }
  const old = btn.innerHTML;
  btn.innerHTML = ok ? `${icon("i-check")} Tersalin!` : `${icon("i-x")} Gagal`;
  setTimeout(() => { btn.innerHTML = old; }, 1600);
}

$("bankToggle").onclick = () => { state.shown = !state.shown; renderBank(); };

async function loadBank() {
  try {
    const [rekSnap, setSnap] = await Promise.all([get(ref(db, "donasi/rekening")), get(ref(db, "donasi/settings"))]);
    state.rekening = rekSnap.exists() ? Object.entries(rekSnap.val()).map(([id, v]) => ({ id, ...v })) : [];
    state.rekening.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    state.settings = setSnap.exists() ? setSnap.val() : {};
    try { localStorage.setItem(LS_BANK, JSON.stringify({ rekening: state.rekening, settings: state.settings })); } catch { /* penuh */ }
  } catch (e) {
    console.warn("Gagal memuat rekening — mencoba salinan offline", e);
    try {
      const c = JSON.parse(localStorage.getItem(LS_BANK) || "null");
      if (c) { state.rekening = c.rekening || []; state.settings = c.settings || {}; }
    } catch { /* abaikan */ }
  }
  renderBank();
}

/* ---------- Nominal ---------- */
const nominalEl = $("dNominal");
nominalEl.addEventListener("input", () => {
  const digits = nominalEl.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10);
  nominalEl.value = digits ? new Intl.NumberFormat("id-ID").format(Number(digits)) : "";
});
const getNominal = () => Number(nominalEl.value.replace(/\D/g, "")) || 0;
$("nominalChips").querySelectorAll("button").forEach(b => b.onclick = () => {
  nominalEl.value = new Intl.NumberFormat("id-ID").format(Number(b.dataset.val));
  nominalEl.focus();
});

/* ---------- Upload bukti transfer ---------- */
async function fileToData(file) {
  if (file.size > 8 * 1024 * 1024) throw Error("Ukuran foto maksimal 8 MB.");
  return await new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.6));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(Error("Foto tidak dapat dibaca")); };
    img.src = url;
  });
}

$("dFile").addEventListener("change", async () => {
  const f = $("dFile").files[0], prev = $("dPreview"), msg = $("dFileMsg");
  if (!f) { state.bukti = ""; state.buktiName = ""; prev.hidden = true; msg.textContent = ""; return; }
  if (!/^image\//.test(f.type || "")) { state.bukti = ""; prev.hidden = true; msg.textContent = "Pilih berupa foto (JPG/PNG) dari galeri atau kamera."; return; }
  msg.textContent = "Memproses foto…";
  try {
    state.bukti = await fileToData(f);
    state.buktiName = f.name || "bukti-transfer.jpg";
    $("dPreviewImg").src = state.bukti;
    $("dPreviewName").textContent = state.buktiName;
    prev.hidden = false;
    msg.textContent = "";
  } catch (e) {
    state.bukti = ""; state.buktiName = ""; prev.hidden = true;
    msg.textContent = e.message || "Foto tidak dapat dibaca. Coba pilih ulang.";
  }
});
$("dPreviewRemove").onclick = () => {
  state.bukti = ""; state.buktiName = "";
  $("dFile").value = ""; $("dPreview").hidden = true; $("dFileMsg").textContent = "";
};

/* ---------- Kirim laporan ---------- */
function resetDonasiForm() {
  $("donasiForm").reset();
  nominalEl.value = "";
  state.bukti = ""; state.buktiName = "";
  $("dPreview").hidden = true; $("dFileMsg").textContent = ""; $("dFormMsg").textContent = "";
}
function showSuccess(d) {
  $("formPanel").hidden = true;
  $("errorPanel").hidden = true;
  const s = $("successPanel"); s.hidden = false;
  $("sucDetail").innerHTML = `
    <div><small>Nama donatur</small><b>${esc(d.nama)}</b></div>
    <div><small>Nominal</small><b>${rupiah(d.nominal)}</b></div>
    ${d.almarhum ? `<div><small>Atas nama almarhum/ah</small><b>${esc(d.almarhum)}</b></div>` : ""}
    <div><small>Waktu laporan</small><b>${new Date().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })} WIB</b></div>`;
  const wa = normalizeWa(state.settings.wa || "");
  const waBtn = $("sucWa");
  waBtn.hidden = !wa;
  if (wa) {
    const text = `Assalamualaikum warahmatullah.\nSaya ${d.nama} baru saja mengirim laporan donasi sebesar ${rupiah(d.nominal)} untuk Masjid Jami' Roudlotul Falah${d.almarhum ? ` (atas nama almarhum/ah: ${d.almarhum})` : ""}.\nMohon kesediaan bendahara memverifikasi bukti transfernya. Jazakumullahu khairan.`;
    waBtn.href = `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;
  }
  s.scrollIntoView({ behavior: "smooth", block: "start" });
}
function showSendError() {
  $("formPanel").hidden = true;
  $("successPanel").hidden = true;
  const s = $("errorPanel"); s.hidden = false;
  const wa = normalizeWa(state.settings.wa || "");
  $("errWa").hidden = !wa;
  s.scrollIntoView({ behavior: "smooth", block: "start" });
}
$("sucAgain").onclick = $("errBack").onclick = () => {
  resetDonasiForm();
  $("successPanel").hidden = true; $("errorPanel").hidden = true;
  $("formPanel").hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
};

$("donasiForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (state.sending) return;
  const msg = $("dFormMsg");
  const nominal = getNominal();
  const nama = $("dNama").value.trim() || "Hamba Allah";
  const almarhum = $("dAlmarhum").value.trim();

  if (nominal < 1000) { msg.textContent = "Nominal minimal Rp1.000 — tulis nominal donasi terlebih dahulu."; nominalEl.focus(); return; }
  if (nominal > 1000000000) { msg.textContent = "Nominal terlalu besar. Untuk donasi di atas Rp1 miliar, silakan hubungi pengurus langsung."; return; }
  if (!state.bukti) { msg.textContent = "Lampirkan bukti transfer (foto mutasi rekening, struk ATM, atau bukti QRIS)."; $("dFile").closest(".dropzone").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
  if (!navigator.onLine) { msg.textContent = "Anda sedang offline. Sambungkan internet terlebih dahulu, atau gunakan tombol WhatsApp bila tersedia."; return; }

  /* Gerbang konfirmasi: cegah foto yang salah terkirim sebagai bukti transfer */
  if (!confirm(`Periksa sekali lagi sebelum mengirim:\n\n• Nominal: ${rupiah(nominal)}\n• Foto dilampirkan: ${state.buktiName || "-"}\n\nPastikan foto ini benar-benar BUKTI TRANSFER Anda sendiri (mutasi rekening, struk ATM, atau bukti QRIS) — bukan foto lain seperti foto masjid atau foto kegiatan.\n\nLaporan yang sudah terkirim hanya dapat diproses oleh bendahara.`)) {
    msg.textContent = "Pengiriman dibatalkan. Periksa kembali foto bukti transfer Anda.";
    return;
  }

  state.sending = true;
  const btn = $("dSubmitBtn");
  const btnHtml = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `${icon("i-clock")} Mengirim…`;
  msg.textContent = "Mengirim laporan donasi…";
  try {
    const pRef = push(ref(db, "donasi/masuk"));
    await set(pRef, { nama, nominal, almarhum, bukti: state.bukti, createdAt: Date.now() });
    const donasiId = pRef.key;
    try {
      const list = readRiwayat();
      list.unshift({ id: donasiId, at: Date.now(), nominal, nama, almarhum });
      localStorage.setItem(LS_RIWAYAT, JSON.stringify(list.slice(0, 12)));
    } catch { /* penyimpanan penuh */ }
    resetDonasiForm();
    renderRiwayat();
    showSuccess({ nama, nominal, almarhum });
  } catch (err) {
    console.warn("Gagal mengirim donasi", err);
    showSendError();
  } finally {
    state.sending = false;
    btn.disabled = false;
    btn.innerHTML = btnHtml;
  }
});

/* ---------- Inisialisasi ---------- */
renderRiwayat();
loadBank();
