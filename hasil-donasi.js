/* Papan Hasil Donasi Publik — Masjid Jami' Roudlotul Falah
   Sumber data: donasi/terbit — ditulis bendahara saat memverifikasi laporan donasi.
   Isi: nama, nominal, (opsional) atas nama almarhum/ah, tanggal. TANPA bukti transfer.
   Diperbarui otomatis & langsung (onValue) setiap bendahara menerbitkan donasi baru. */

import { db } from "./firebase-config.js";
import { ref, onValue } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rupiah = n => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(n) || 0);
const fmtFull = ts => new Date(ts).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fmtShort = ts => new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
const icon = n => `<svg class="icon"><use href="#${n}"/></svg>`;
const MAX_ROWS = 80;

let lastCount = 0;

function render(list) {
  const sorted = list.slice().sort((a, b) => (b.verifiedAt || b.createdAt || 0) - (a.verifiedAt || a.createdAt || 0));
  const total = sorted.reduce((a, d) => a + (Number(d.nominal) || 0), 0);

  $("stTotal").textContent = rupiah(total);
  $("stCount").textContent = `${sorted.length} donasi`;
  $("stLast").textContent = sorted.length ? fmtFull(sorted[0].verifiedAt || sorted[0].createdAt || Date.now()) : "—";

  const box = $("donasiList");

  if (!sorted.length) {
    box.innerHTML = `<div class="empty-board">${icon("i-donasi")}
      <b>Belum ada donasi terverifikasi</b>
      <small>Jadilah yang pertama! Donasi Anda akan otomatis tampil di papan ini setelah bendahara memverifikasi bukti transfer.</small>
      <a href="donasi.html" class="gold-button" style="margin-top:14px">Donasi Sekarang</a></div>`;
    lastCount = 0;
    return;
  }

  const rows = sorted.slice(0, MAX_ROWS).map((d, i) => {
    const nama = (d.nama || "Hamba Allah").trim() || "Hamba Allah";
    const inisial = esc(nama.charAt(0).toUpperCase());
    const tanggal = fmtShort(d.verifiedAt || d.createdAt || Date.now());
    const anim = lastCount && i < (lastCount < sorted.length ? sorted.length - lastCount : 0) ? " rev" : "";
    return `<div class="hs-row${anim}">
      <span class="hs-ava">${inisial}</span>
      <div class="hs-main">
        <b>${esc(nama)}</b>
        <small>${d.almarhum ? `atas nama almarhum/ah ${esc(d.almarhum)} • ` : ""}${tanggal}</small>
      </div>
      <div class="hs-amt"><strong>${rupiah(d.nominal)}</strong><span>${icon("i-check")} Terverifikasi</span></div>
    </div>`;
  }).join("");

  box.innerHTML = rows + (sorted.length > MAX_ROWS ? `<p class="hs-more">Menampilkan ${MAX_ROWS} donasi terbaru dari total ${sorted.length} donasi terverifikasi.</p>` : "");
  lastCount = sorted.length;
}

/* Diperbarui langsung tanpa muat ulang halaman */
onValue(ref(db, "donasi/terbit"),
  snap => render(snap.exists() ? Object.values(snap.val()) : []),
  err => {
    console.warn("Papan donasi tidak dapat dimuat:", err?.message || err);
    $("stTotal").textContent = $("stCount").textContent = $("stLast").textContent = "—";
    $("donasiList").innerHTML = `<div class="empty-board">${icon("i-info")}
      <b>Papan belum dapat dimuat</b>
      <small>Aturan keamanan database belum mengizinkan pembacaan <b>donasi/terbit</b>. Pengurus dapat menyalin blok aturan "donasi" dari panduan yang diberikan developer ke Firebase Console → Realtime Database → Rules, lalu klik Publish.</small></div>`;
  }
);
