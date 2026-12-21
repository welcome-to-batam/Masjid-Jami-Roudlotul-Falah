/* Buku Kas & Laporan Keuangan — Masjid Jami' Roudlotul Falah
   Sumber data: Firebase `keuangan` (hanya status "disetujui"), saldo awal dari `keuangan_meta`,
   identitas masjid dari `masjid/identitas` untuk kop laporan cetak. */

import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { ref, get, update } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

const $ = id => document.getElementById(id);
const FIN_ROLES = ["bendahara", "ketua_dkm", "super_admin"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

const rupiah = n => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(n) || 0);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shortRp = n => n >= 1e9 ? (n / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " M" : n >= 1e6 ? Math.round(n / 1e6) + " jt" : n >= 1e3 ? Math.round(n / 1e3) + " rb" : String(n);

/* ---------- Tanggal (zona WIB) ---------- */
function jakartaYMD(d = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(d).split("-");
  return { y: Number(p[0]), m: Number(p[1]), d: Number(p[2]) };
}
function parseTxDate(t) {
  if (typeof t === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t)) { const [y, m, d] = t.split("-").map(Number); return new Date(y, m - 1, d); }
  if (t && Date.parse(t)) return new Date(t);
  return null;
}
const txDateMs = t => (parseTxDate(t.tanggal)?.getTime() ?? Number(t.createdAt)) || 0;
function fmtShort(ms) {
  if (!ms) return "—";
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
function fmtLong(ms) {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric" }).format(new Date(ms));
}

/* ---------- State ---------- */
const state = { tx: [], saldoAwal: 0, identity: {}, isAdmin: false, pendingCount: 0, loadedAt: 0 };
const values = obj => obj ? Object.entries(obj).map(([id, v]) => ({ id, ...v })) : [];

/* ---------- Filter ---------- */
function periodBounds() {
  const { y, m, d } = jakartaYMD();
  const endToday = new Date(y, m - 1, d, 23, 59, 59).getTime();
  switch ($("periodSel").value) {
    case "bulan": return { from: new Date(y, m - 1, 1).getTime(), to: endToday, label: "Bulan ini" };
    case "3bulan": return { from: new Date(y, m - 3, 1).getTime(), to: endToday, label: "3 bulan terakhir" };
    case "tahun": return { from: new Date(y, 0, 1).getTime(), to: endToday, label: `Tahun ${y}` };
    case "khusus": {
      const f = parseTxDate($("dateFrom").value), t = parseTxDate($("dateTo").value);
      return {
        from: f ? f.getTime() : null,
        to: t ? new Date(t.getFullYear(), t.getMonth(), t.getDate(), 23, 59, 59).getTime() : null,
        label: "Rentang khusus"
      };
    }
    default: return { from: null, to: null, label: "Seluruh periode pembukuan" };
  }
}
function periodLabelLong(p) {
  const { from, to, label } = p;
  const parts = [];
  parts.push(from !== null ? fmtLong(from) : "awal pencatatan");
  parts.push(to !== null ? fmtLong(to) : "hari ini");
  if ($("periodSel").value === "semua") return "Seluruh periode pembukuan (semua transaksi disetujui)";
  return `${label}: ${parts[0]} s.d. ${parts[1]}`;
}
function applyFilters() {
  const p = periodBounds();
  const cat = $("catSel").value;
  const q = $("searchInput").value.trim().toLowerCase();
  return state.tx.filter(t => {
    const ms = txDateMs(t);
    if (p.from !== null && ms < p.from) return false;
    if (p.to !== null && ms > p.to) return false;
    if (cat !== "semua" && (t.kategori || "Lainnya") !== cat) return false;
    if (q && !(`${t.judul || ""} ${t.deskripsi || ""} ${t.kategori || ""}`.toLowerCase().includes(q))) return false;
    return true;
  }).sort((a, b) => txDateMs(a) - txDateMs(b) || (a.createdAt || 0) - (b.createdAt || 0));
}

/* ---------- Saldo berjalan ---------- */
function runningSaldo() {
  const map = {};
  let saldo = state.saldoAwal;
  [...state.tx].sort((a, b) => txDateMs(a) - txDateMs(b) || (a.createdAt || 0) - (b.createdAt || 0)).forEach(t => {
    saldo += t.jenis === "pengeluaran" ? -Number(t.nominal || 0) : Number(t.nominal || 0);
    map[t.id] = saldo;
  });
  return map;
}
function saldoAkhirPeriode() {
  const { to } = periodBounds();
  let saldo = state.saldoAwal;
  state.tx.forEach(t => { if (to === null || txDateMs(t) <= to) saldo += t.jenis === "pengeluaran" ? -Number(t.nominal || 0) : Number(t.nominal || 0); });
  return saldo;
}

/* ---------- Render ---------- */
function render() {
  const filtered = applyFilters();
  const map = runningSaldo();
  let income = 0, expense = 0;
  filtered.forEach(t => { if (t.jenis === "pengeluaran") expense += Number(t.nominal || 0); else income += Number(t.nominal || 0); });

  $("sumSaldoAwal").textContent = rupiah(state.saldoAwal);
  $("sumIncome").textContent = rupiah(income);
  $("sumExpense").textContent = rupiah(expense);
  const akhir = saldoAkhirPeriode();
  $("sumBalance").textContent = rupiah(akhir);
  $("footIncome").textContent = filtered.length ? rupiah(income) : "—";
  $("footExpense").textContent = filtered.length ? rupiah(expense) : "—";
  $("footBalance").textContent = rupiah(akhir);
  $("printPeriod").textContent = "Periode: " + periodLabelLong(periodBounds());
  $("printSummary").innerHTML = `
    <span>Saldo Awal: <b>${rupiah(state.saldoAwal)}</b></span>
    <span>Total Pemasukan: <b>${filtered.length ? rupiah(income) : "Rp 0"}</b></span>
    <span>Total Pengeluaran: <b>${filtered.length ? rupiah(expense) : "Rp 0"}</b></span>
    <span>Saldo Akhir: <b>${rupiah(akhir)}</b></span>`;
  $("rowCount").textContent = `Menampilkan ${filtered.length} dari ${state.tx.length} transaksi disetujui`;
  $("updatedInfo").textContent = state.loadedAt ? `Sumber: Firebase • dimuat ${new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" }).format(state.loadedAt)} WIB` : "";

  const body = $("ledgerBody");
  if (!state.tx.length) {
    body.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--muted)"><b style="color:var(--green)">Buku kas masih kosong</b><br><small>Transaksi yang diinput bendahara melalui Panel Admin dan telah disetujui akan otomatis tampil di sini.</small></td></tr>`;
  } else if (!filtered.length) {
    body.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--muted)">Tidak ada transaksi yang cocok dengan filter. Coba ubah periode/kategori atau tekan <b>Reset</b>.</td></tr>`;
  } else {
    body.innerHTML = filtered.map((t, i) => {
      const out = t.jenis === "pengeluaran";
      return `<tr>
        <td class="no">${i + 1}</td>
        <td class="num" style="text-align:left">${fmtShort(txDateMs(t))}</td>
        <td class="desc"><b>${esc(t.judul || "Transaksi")}</b>${t.deskripsi ? `<small>${esc(t.deskripsi)}</small>` : ""}</td>
        <td><span class="badge-cat">${esc(t.kategori || "Lainnya")}</span></td>
        <td class="num">${out ? "" : `<span class="income">${rupiah(t.nominal)}</span>`}</td>
        <td class="num">${out ? `<span class="expense">${rupiah(t.nominal)}</span>` : ""}</td>
        <td class="num"><b>${rupiah(map[t.id] ?? 0)}</b></td>
      </tr>`;
    }).join("");
  }

  const pn = $("pendingNote");
  if (state.isAdmin && state.pendingCount > 0) {
    pn.hidden = false;
    pn.innerHTML = `<span>ℹ️ ${state.pendingCount} transaksi masih <b>menunggu persetujuan</b> dan belum masuk buku kas.</span>`;
  } else pn.hidden = true;
}

/* ---------- Grafik 12 bulan (SVG) ---------- */
function renderChart() {
  const { y, m } = jakartaYMD();
  const keys = [];
  for (let i = 11; i >= 0; i--) { const d = new Date(y, m - 1 - i, 1); keys.push({ y: d.getFullYear(), m: d.getMonth(), label: MONTHS[d.getMonth()] }); }
  const agg = keys.map(k => ({ ...k, inc: 0, exp: 0 }));
  state.tx.forEach(t => {
    const d = parseTxDate(t.tanggal); if (!d) return;
    const k = agg.find(a => a.y === d.getFullYear() && a.m === d.getMonth()); if (!k) return;
    if (t.jenis === "pengeluaran") k.exp += Number(t.nominal || 0); else k.inc += Number(t.nominal || 0);
  });
  const max = Math.max(...agg.map(a => Math.max(a.inc, a.exp)));
  const box = $("chartBox");
  if (!max) { box.innerHTML = `<p style="color:var(--muted);font-size:13px;padding:18px 0">Belum ada transaksi dalam 12 bulan terakhir. Grafik akan muncul otomatis setelah ada transaksi disetujui.</p>`; return; }

  const W = 760, H = 250, padL = 46, padR = 8, chartH = 178;
  const slot = (W - padL - padR) / 12, barW = 17;
  const yFor = v => 22 + chartH - (v / max) * chartH;
  let grid = "", bars = "";
  [0, 0.5, 1].forEach(f => {
    const yy = yFor(max * f);
    grid += `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="#e2ebe5" stroke-width="1"/>`;
    grid += `<text x="${padL - 6}" y="${yy + 3.5}" text-anchor="end" font-size="9.5" fill="#6c7c73" font-weight="700">${f ? shortRp(max * f) : "0"}</text>`;
  });
  agg.forEach((a, i) => {
    const cx = padL + slot * i + slot / 2;
    const yi = a.inc ? yFor(a.inc) : yFor(0), ye = a.exp ? yFor(a.exp) : yFor(0);
    if (a.inc) bars += `<rect x="${cx - barW - 3}" y="${yi}" width="${barW}" height="${22 + chartH - yi}" rx="3" fill="#1f7654"><title>${a.label} ${a.y} — Pemasukan: ${rupiah(a.inc)}</title></rect>`;
    if (a.exp) bars += `<rect x="${cx + 3}" y="${ye}" width="${barW}" height="${22 + chartH - ye}" rx="3" fill="#cf6d3c"><title>${a.label} ${a.y} — Pengeluaran: ${rupiah(a.exp)}</title></rect>`;
    bars += `<text x="${cx}" y="${242}" text-anchor="middle" font-size="10" font-weight="800" fill="#6c7c73">${a.label}</text>`;
  });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik pemasukan dan pengeluaran 12 bulan terakhir">${grid}${bars}</svg>`;
}

/* ---------- Kop laporan ---------- */
function renderKop() {
  const id = state.identity || {};
  $("kopName").textContent = (id.nama || "MASJID JAMI' ROUDLOTUL FALAH").toUpperCase();
  $("kopAddress").textContent = id.alamat || "Campurejo, Kecamatan Panceng, Kabupaten Gresik, Jawa Timur.";
  if (id.logo) $("kopLogo").src = id.logo;
}

/* ---------- Ekspor CSV ---------- */
function exportCSV() {
  const filtered = applyFilters();
  if (!filtered.length) { alert("Tidak ada baris untuk diekspor. Ubah filter terlebih dahulu."); return; }
  const map = runningSaldo();
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const { y, m, d } = jakartaYMD();
  const lines = [
    ["No", "Tanggal", "Uraian", "Kategori", "Pemasukan", "Pengeluaran", "Saldo"].map(q).join(";")
  ];
  filtered.forEach((t, i) => {
    const ms = txDateMs(t), dt = ms ? new Date(ms) : null;
    const tgl = dt ? `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}/${dt.getFullYear()}` : "";
    const inc = t.jenis !== "pengeluaran" ? Number(t.nominal || 0) : 0;
    const exp = t.jenis === "pengeluaran" ? Number(t.nominal || 0) : 0;
    lines.push([i + 1, tgl, t.judul || "", t.kategori || "Lainnya", inc, exp, map[t.id] ?? 0].map(q).join(";"));
  });
  lines.push(["", "", "TOTAL PERIODE TERPILIH", "", filtered.reduce((s, t) => s + (t.jenis !== "pengeluaran" ? Number(t.nominal || 0) : 0), 0), filtered.reduce((s, t) => s + (t.jenis === "pengeluaran" ? Number(t.nominal || 0) : 0), 0), saldoAkhirPeriode()].map(q).join(";"));
  lines.push(["", "", "SALDO AWAL", state.saldoAwal, "", "", ""].map(q).join(";"));
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `buku-kas-masjid-${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- Cetak ---------- */
function printReport() {
  $("printDate").textContent = fmtLong(new Date().getTime());
  window.print();
}
$("printDate").textContent = fmtLong(new Date().getTime());

/* ---------- Hak akses admin ---------- */
function setAdminUI(admin) {
  state.isAdmin = admin;
  $("printBtn").hidden = !admin;
  $("csvBtn").hidden = !admin;
  $("saldoEdit").hidden = !admin;
  $("adminNotice").hidden = admin;
  render();
}

/* ---------- Inisialisasi ---------- */
async function init() {
  ["periodSel", "dateFrom", "dateTo", "catSel"].forEach(id => $(id).addEventListener("change", () => { $("customRange").hidden = $("periodSel").value !== "khusus"; render(); }));
  $("searchInput").addEventListener("input", render);
  $("resetFilter").addEventListener("click", () => { $("periodSel").value = "semua"; $("catSel").value = "semua"; $("searchInput").value = ""; $("dateFrom").value = ""; $("dateTo").value = ""; $("customRange").hidden = true; render(); });
  $("printBtn").addEventListener("click", printReport);
  $("csvBtn").addEventListener("click", exportCSV);
  $("saldoEdit").addEventListener("click", async () => {
    const raw = prompt("Masukkan saldo awal kas masjid (angka saja, contoh: 2500000):", state.saldoAwal || "");
    if (raw === null) return;
    const n = Number(String(raw).replace(/[^\d]/g, ""));
    if (Number.isNaN(n) || n < 0) { alert("Nilai tidak valid. Masukkan angka, misal 2500000."); return; }
    try {
      await update(ref(db, "keuangan_meta"), { saldoAwal: n, updatedAt: Date.now() });
      state.saldoAwal = n;
      render();
    } catch (e) { console.error(e); alert("Gagal menyimpan saldo awal. Periksa koneksi dan hak akses."); }
  });

  try {
    const [kSnap, metaSnap, idSnap] = await Promise.all([
      get(ref(db, "keuangan")).catch(() => null),
      get(ref(db, "keuangan_meta")).catch(() => null),
      get(ref(db, "masjid/identitas")).catch(() => null)
    ]);
    const all = kSnap && kSnap.exists() ? values(kSnap.val()) : [];
    state.tx = all.filter(t => t.status === "disetujui" && Number(t.nominal) > 0);
    state.pendingCount = all.filter(t => t.status !== "disetujui").length;
    state.saldoAwal = metaSnap && metaSnap.exists() ? Number(metaSnap.val().saldoAwal || 0) : 0;
    state.identity = idSnap && idSnap.exists() ? idSnap.val() : {};
    state.loadedAt = Date.now();
  } catch (e) { console.warn("Gagal memuat data keuangan", e); }

  renderKop();
  render();
  renderChart();

  onAuthStateChanged(auth, async user => {
    if (!user) { setAdminUI(false); return; }
    try {
      const snap = await get(ref(db, `admins/${user.uid}`));
      const p = snap.val();
      setAdminUI(!!p && p.aktif === true && FIN_ROLES.includes(p.peran || ""));
    } catch (e) { console.warn(e); setAdminUI(false); }
  });
}
init();

