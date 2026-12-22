import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { ref, get, push, set, update, remove } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

const $ = id => document.getElementById(id);
const modules = [
 ["berita", "Berita & Pengumuman", "Admin publikasi, sekretaris, ketua, dan super admin."],
 ["kegiatan", "Kegiatan", "Admin kegiatan, sekretaris, ketua, dan super admin."],
 ["kajian", "Kajian Islam", "Admin kegiatan, ketua, dan super admin."],
 ["pengurus", "Pengurus", "Sekretaris, ketua, dan super admin."],
 ["pelayanan", "Pelayanan Jamaah", "Admin pelayanan, ketua, dan super admin."],
 ["galeri", "Galeri", "Admin publikasi, admin kegiatan, dan super admin."],
 ["keuangan", "Keuangan", "Bendahara, ketua, dan super admin."],
 ["donasi", "Donasi & QRIS", "Bendahara, ketua, dan super admin. Kelola rekening/QRIS, nomor WA konfirmasi, dan verifikasi laporan donasi jamaah."],
 ["identitas", "Profil Masjid", "Sekretaris, ketua, dan super admin. Mengatur identitas yang tampil di beranda."]
];
let currentUser = null, currentRole = "", currentModule = "berita", records = [], identitasData = null;
const permissions = {
 super_admin: modules.map(x => x[0]),
 ketua_dkm: modules.map(x => x[0]),
 sekretaris: ["berita", "kegiatan", "pengurus", "identitas"],
 bendahara: ["keuangan", "donasi"],
 admin_kegiatan: ["kegiatan", "kajian", "galeri"],
 admin_publikasi: ["berita", "galeri"],
 admin_pelayanan: ["pelayanan"]
};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function canApprove() { return ["super_admin", "ketua_dkm", "bendahara"].includes(currentRole); }
function drawTabs() {
 const allowed = modules.filter(m => (permissions[currentRole] || []).includes(m[0]));
 $("moduleTabs").innerHTML = allowed.map(m => `<button class="tab-button ${m[0] === currentModule ? "active" : ""}" data-module="${m[0]}">${m[1]}</button>`).join("");
 $("moduleTabs").querySelectorAll("button").forEach(b => b.onclick = () => selectModule(b.dataset.module));
 if (!allowed.some(m => m[0] === currentModule)) currentModule = allowed[0]?.[0] || "";
}
function selectModule(m) {
 currentModule = m;
 const meta = modules.find(x => x[0] === m);
 $("moduleTitle").textContent = meta?.[1] || "Kelola Data";
 $("moduleHelp").textContent = meta?.[2] || "";
 const isIdentitas = m === "identitas";
 const isDonasi = m === "donasi";
 $("identitasPanel").hidden = !isIdentitas;
 $("recordPanel").hidden = isIdentitas || isDonasi;
 $("recordListPanel").hidden = isIdentitas || isDonasi;
 $("donasiPanel").hidden = !isDonasi;
 $("donasiMasukPanel").hidden = !isDonasi;
 $("financeFields").hidden = m !== "keuangan";
 drawTabs();
 if (isIdentitas) loadIdentitas(); else if (isDonasi) loadDonasi(); else loadRecords();
}
async function loadRecords() {
 if (!currentModule) return;
 const snap = await get(ref(db, currentModule)); records = snap.exists() ? Object.entries(snap.val()).map(([id, v]) => ({ id, ...v })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) : [];
 $("recordList").innerHTML = records.length ? records.map(r => `<article class="admin-record"><div><b>${esc(r.judul || r.nama || "Tanpa judul")}</b><small>${esc(r.tanggal || "")} ${r.nominal ? " • Rp" + Number(r.nominal).toLocaleString("id-ID") : ""} ${r.kategori && currentModule === "keuangan" ? " • " + esc(r.kategori) : ""} ${r.status ? " • " + esc(r.status) : ""}</small><p>${esc(r.deskripsi || r.keterangan || "")}</p></div><div class="record-actions"><button data-edit="${r.id}" class="mini-button">Edit</button><button data-delete="${r.id}" class="mini-button danger">Hapus</button>${currentModule === "keuangan" && r.status !== "disetujui" && canApprove() ? `<button data-approve="${r.id}" class="mini-button approve">Setujui</button>` : ""}</div></article>`).join("") : "<p class='empty'>Belum ada data.</p>";
 $("recordList").querySelectorAll("[data-edit]").forEach(b => b.onclick = () => editRecord(b.dataset.edit));
 $("recordList").querySelectorAll("[data-delete]").forEach(b => b.onclick = () => deleteRecord(b.dataset.delete));
 $("recordList").querySelectorAll("[data-approve]").forEach(b => b.onclick = () => approveRecord(b.dataset.approve));
}
function editRecord(id) { const r = records.find(x => x.id === id); if (!r) return; $("recordId").value = id; $("judul").value = r.judul || r.nama || ""; $("deskripsi").value = r.deskripsi || r.keterangan || ""; $("tanggal").value = r.tanggal || ""; $("lokasi").value = r.lokasi || r.jabatan || ""; $("jenis").value = r.jenis || "pemasukan"; $("kategori").value = r.kategori || "Lainnya"; $("nominal").value = r.nominal || ""; $("status").value = r.status || "menunggu"; window.scrollTo({ top: 0, behavior: "smooth" }); }
function resetForm() { $("recordForm").reset(); $("recordId").value = ""; $("formMessage").textContent = ""; }

/* ---------- Profil Masjid (identitas) ---------- */
async function loadIdentitas() {
 try {
  const snap = await get(ref(db, "masjid/identitas"));
  identitasData = snap.exists() ? snap.val() : {};
 } catch (e) { console.warn(e); identitasData = {}; }
 fillIdentitasForm();
}
function fillIdentitasForm() {
 const d = identitasData || {};
 $("idNama").value = d.nama || "";
 $("idProfil").value = d.profil || "";
 $("idAlamat").value = d.alamat || "";
 $("idMaps").value = d.maps || "";
 $("idLogo").value = d.logo || "";
 $("idBanner").value = d.banner || "";
 $("identitasMessage").textContent = "";
}
$("identitasForm").addEventListener("submit", async e => {
 e.preventDefault();
 $("identitasMessage").textContent = "Menyimpan...";
 try {
  const data = {
   nama: $("idNama").value.trim(),
   profil: $("idProfil").value.trim(),
   alamat: $("idAlamat").value.trim(),
   maps: $("idMaps").value.trim(),
   logo: $("idLogo").value.trim(),
   banner: $("idBanner").value.trim(),
   createdAt: identitasData?.createdAt || Date.now(),
   updatedAt: Date.now(),
   updatedBy: currentUser.uid
  };
  identitasData = { ...(identitasData || {}), ...data };
  await set(ref(db, "masjid/identitas"), identitasData);
  $("identitasMessage").textContent = "Profil masjid berhasil disimpan dan langsung tampil di beranda.";
 } catch (err) { console.error(err); $("identitasMessage").textContent = "Gagal menyimpan. Periksa koneksi dan Firebase Rules. " + err.message; }
});
$("idResetBtn").onclick = fillIdentitasForm;

/* ---------- Data umum ---------- */
async function fileToData(file) { if (!file) return ""; if (file.size > 5 * 1024 * 1024) throw Error("Ukuran foto maksimal 5 MB sebelum kompresi."); return await new Promise((resolve, reject) => { const img = new Image(), url = URL.createObjectURL(file); img.onload = () => { const scale = Math.min(1, 1000 / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); resolve(c.toDataURL("image/jpeg", .65)); }; img.onerror = reject; img.src = url; }); }
$("recordForm").addEventListener("submit", async e => { e.preventDefault(); $("formMessage").textContent = "Menyimpan..."; try {
 const old = records.find(x => x.id === $("recordId").value); let foto = old?.foto || ""; const file = $("fotoFile").files[0]; if (file) foto = await fileToData(file);
 const data = { judul: $("judul").value.trim(), deskripsi: $("deskripsi").value.trim(), tanggal: $("tanggal").value, lokasi: $("lokasi").value.trim(), foto, createdAt: old?.createdAt || Date.now(), updatedAt: Date.now(), updatedBy: currentUser.uid, publikasi: "publik" };
 if (currentModule === "keuangan") { data.jenis = $("jenis").value; data.kategori = $("kategori").value; data.nominal = Number($("nominal").value || 0); data.status = $("status").value; if (!old) data.status = "menunggu"; if (data.status === "disetujui" && !canApprove()) data.status = "menunggu"; }
 const id = $("recordId").value; if (id) await update(ref(db, `${currentModule}/${id}`), data); else await set(push(ref(db, currentModule)), data);
 $("formMessage").textContent = "Data berhasil disimpan."; resetForm(); await loadRecords();
 } catch (err) { console.error(err); $("formMessage").textContent = "Gagal menyimpan. Periksa koneksi dan Firebase Rules. " + err.message; }
});
async function deleteRecord(id) { if (!confirm("Hapus data ini?")) return; try { await remove(ref(db, `${currentModule}/${id}`)); await loadRecords(); } catch (e) { alert("Tidak dapat menghapus data. Periksa hak akses."); } }
async function approveRecord(id) { if (!canApprove()) return; try { await update(ref(db, `${currentModule}/${id}`), { status: "disetujui", approvedAt: Date.now(), approvedBy: currentUser.uid }); await loadRecords(); } catch (e) { alert("Gagal menyetujui transaksi."); } }
/* ---------- Donasi & QRIS ---------- */
let rekList = [], masukList = [], donasiSet = {}, editingRek = "", qrRemove = false;
function normalizeWa(v) { let d = String(v || "").replace(/\D/g, ""); if (d.startsWith("0")) d = "62" + d.slice(1); return d; }
function wibToday() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date()); }
async function qrToData(file) {
 if (!file) return ""; if (file.size > 6 * 1024 * 1024) throw Error("Ukuran foto QR maksimal 6 MB.");
 const isPng = /png/i.test(file.type || "");
 return await new Promise((resolve, reject) => { const img = new Image(), url = URL.createObjectURL(file); img.onload = () => { const scale = Math.min(1, 800 / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); resolve(c.toDataURL(isPng ? "image/png" : "image/jpeg", 0.85)); }; img.onerror = () => { URL.revokeObjectURL(url); reject(Error("Foto QR tidak dapat dibaca")); }; img.src = url; });
}
async function loadDonasi() {
 $("rekMessage").textContent = ""; $("waMessage").textContent = "";
 try {
  const [r, s, m] = await Promise.all([get(ref(db, "donasi/rekening")), get(ref(db, "donasi/settings")), get(ref(db, "donasi/masuk"))]);
  rekList = r.exists() ? Object.entries(r.val()).map(([id, v]) => ({ id, ...v })) : [];
  rekList.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  donasiSet = s.exists() ? s.val() : {};
  masukList = m.exists() ? Object.entries(m.val()).map(([id, v]) => ({ id, ...v })) : [];
  masukList.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
 } catch (e) { console.error(e); $("rekMessage").textContent = "Gagal memuat data donasi: " + e.message; }
 $("waInput").value = donasiSet.wa || "";
 resetRekForm();
 renderRek(); renderMasuk();
}
function resetRekForm() { editingRek = ""; qrRemove = false; $("rekId").value = ""; $("rekForm").reset(); $("rekQrImg").removeAttribute("src"); $("rekQrPreview").hidden = true; $("rekSaveBtn").textContent = "Simpan Rekening"; }
function renderRek() {
 $("rekCount").textContent = `${rekList.length} rekening terpasang`;
 $("rekList").innerHTML = rekList.length ? rekList.map(r => `<article class="admin-record"><div><b>${esc(r.bank)} — ${esc(r.nomor)}</b><small>a.n. ${esc(r.atasNama)} ${r.qr ? " • QR terpasang" : " • tanpa QR"}</small>${r.qr ? `<img src="${esc(r.qr)}" alt="QR ${esc(r.bank)}" style="width:64px;height:64px;object-fit:contain;border:1px solid var(--line);border-radius:8px;margin-top:6px;background:#fff">` : ""}</div><div class="record-actions"><button data-rekedit="${r.id}" class="mini-button">Edit</button><button data-rekdel="${r.id}" class="mini-button danger">Hapus</button></div></article>`).join("") : "<p class='empty'>Belum ada rekening. Tambahkan lewat formulir di atas — rekening akan langsung tampil di halaman Donasi jamaah.</p>";
 $("rekList").querySelectorAll("[data-rekedit]").forEach(b => b.onclick = () => editRek(b.dataset.rekedit));
 $("rekList").querySelectorAll("[data-rekdel]").forEach(b => b.onclick = () => deleteRek(b.dataset.rekdel));
}
function editRek(id) { const r = rekList.find(x => x.id === id); if (!r) return; editingRek = id; $("rekId").value = id; $("rekBank").value = r.bank || ""; $("rekNomor").value = r.nomor || ""; $("rekAtasNama").value = r.atasNama || ""; if (r.qr) { $("rekQrImg").src = r.qr; $("rekQrPreview").hidden = false; } else { $("rekQrImg").removeAttribute("src"); $("rekQrPreview").hidden = true; } qrRemove = false; $("rekQrFile").value = ""; $("rekSaveBtn").textContent = "Perbarui Rekening"; window.scrollTo({ top: 0, behavior: "smooth" }); }
async function deleteRek(id) { if (!confirm("Hapus rekening ini dari halaman donasi jamaah?")) return; try { await remove(ref(db, `donasi/rekening/${id}`)); await loadDonasi(); } catch (e) { alert("Gagal menghapus rekening. Periksa hak akses."); } }
$("rekQrFile").addEventListener("change", () => { qrRemove = false; const f = $("rekQrFile").files[0]; if (f) { $("rekQrImg").src = URL.createObjectURL(f); $("rekQrPreview").hidden = false; } else { $("rekQrImg").removeAttribute("src"); $("rekQrPreview").hidden = true; } });
$("rekQrRemove").onclick = () => { $("rekQrFile").value = ""; $("rekQrImg").removeAttribute("src"); $("rekQrPreview").hidden = true; qrRemove = true; };
$("rekForm").addEventListener("submit", async e => {
 e.preventDefault(); $("rekMessage").textContent = "Menyimpan...";
 try {
  const old = rekList.find(x => x.id === editingRek);
  const bank = $("rekBank").value.trim(), nomor = $("rekNomor").value.trim(), atasNama = $("rekAtasNama").value.trim();
  if (!bank || !nomor || !atasNama) throw Error("Lengkapi nama bank, nomor rekening, dan atas nama.");
  let qr = old?.qr || ""; const f = $("rekQrFile").files[0];
  if (f) qr = await qrToData(f); else if (qrRemove) qr = "";
  const data = { bank, nomor, atasNama, qr, createdAt: old?.createdAt || Date.now(), updatedAt: Date.now(), updatedBy: currentUser.uid };
  if (editingRek) await update(ref(db, `donasi/rekening/${editingRek}`), data); else await set(push(ref(db, "donasi/rekening")), data);
  $("rekMessage").textContent = "Rekening tersimpan dan langsung tampil di halaman Donasi jamaah.";
  resetRekForm(); await loadDonasi();
 } catch (err) { console.error(err); $("rekMessage").textContent = "Gagal menyimpan: " + err.message; }
});
$("rekResetBtn").onclick = resetRekForm;
$("waForm").addEventListener("submit", async e => {
 e.preventDefault(); $("waMessage").textContent = "Menyimpan...";
 const raw = $("waInput").value.trim();
 if (raw && !/^[+]?[\d\s-]{8,18}$/.test(raw)) { $("waMessage").textContent = "Format nomor tidak valid. Contoh: 081234567890"; return; }
 try {
  await set(ref(db, "donasi/settings"), { wa: normalizeWa(raw), updatedAt: Date.now(), updatedBy: currentUser.uid });
  $("waMessage").textContent = raw ? "Nomor tersimpan — jamaah akan melihat tombol konfirmasi WhatsApp setelah mengirim donasi." : "Nomor dihapus — tombol WhatsApp disembunyikan dari halaman donasi.";
 } catch (err) { console.error(err); $("waMessage").textContent = "Gagal menyimpan: " + err.message; }
});
function renderMasuk() {
 $("masukCount").textContent = `${masukList.length} laporan menunggu tindak lanjut`;
 const box = $("masukList");
 box.innerHTML = masukList.length ? masukList.map(d => `<article class="admin-record"><div><b>${esc(d.nama)} — Rp${Number(d.nominal).toLocaleString("id-ID")}</b><small>${d.almarhum ? `atas nama almarhum/ah: ${esc(d.almarhum)} • ` : ""}${new Date(d.createdAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</small>${d.bukti ? `<img class="bukti-thumb" src="${esc(d.bukti)}" alt="Bukti transfer" data-view="${d.id}">` : ""}</div><div class="record-actions"><button data-kas="${d.id}" class="mini-button approve">Terima &amp; Catat ke Kas</button><button data-masukdel="${d.id}" class="mini-button danger">Hapus</button></div></article>`).join("") : "<p class='empty'>Belum ada laporan donasi. Laporan jamaah dari halaman Donasi akan muncul di sini.</p>";
 box.querySelectorAll("[data-view]").forEach(img => img.onclick = () => { const d = masukList.find(x => x.id === img.dataset.view); $("buktiImg").src = d?.bukti || img.src; $("buktiViewer").hidden = false; });
 box.querySelectorAll("[data-kas]").forEach(b => b.onclick = () => catatKeKas(b.dataset.kas));
 box.querySelectorAll("[data-masukdel]").forEach(b => b.onclick = () => deleteMasuk(b.dataset.masukdel));
}
$("buktiClose").onclick = () => $("buktiViewer").hidden = true;
$("buktiViewer").addEventListener("click", e => { if (e.target.id === "buktiViewer") $("buktiViewer").hidden = true; });
async function catatKeKas(id) {
 const d = masukList.find(x => x.id === id); if (!d) return;
 if (!confirm(`Catat donasi dari ${d.nama} sebesar Rp${Number(d.nominal).toLocaleString("id-ID")} ke buku kas?\nStatus awal: menunggu persetujuan.`)) return;
 try {
  await set(push(ref(db, "keuangan")), { judul: `Donasi — ${d.nama}`, deskripsi: `Donasi via website${d.almarhum ? ` • atas nama almarhum/ah: ${d.almarhum}` : ""}`, tanggal: wibToday(), jenis: "pemasukan", kategori: "Infak & Sedekah", nominal: Number(d.nominal) || 0, status: "menunggu", createdAt: Date.now(), updatedAt: Date.now(), updatedBy: currentUser.uid, publikasi: "publik" });
  await remove(ref(db, `donasi/masuk/${id}`));
  await loadDonasi();
 } catch (e) { console.error(e); alert("Gagal mencatat ke kas: " + e.message); }
}
async function deleteMasuk(id) { if (!confirm("Hapus laporan donasi ini? Pastikan buktinya tidak dibutuhkan lagi.")) return; try { await remove(ref(db, `donasi/masuk/${id}`)); await loadDonasi(); } catch (e) { alert("Gagal menghapus laporan. Periksa hak akses."); } }
$("resetBtn").onclick = resetForm;
$("logoutBtn").onclick = async () => { await signOut(auth); location.href = "login.html"; };
onAuthStateChanged(auth, async user => {
 if (!user) { location.href = "login.html"; return; } currentUser = user;
 try { const snap = await get(ref(db, `admins/${user.uid}`)); const profile = snap.val();
 if (!profile || profile.aktif !== true) { $("adminInfo").textContent = "Akun belum memiliki hak akses."; $("accessDenied").hidden = false; return; }
 currentRole = profile.peran || ""; $("adminInfo").textContent = `Login sebagai ${profile.nama || user.email} • Peran: ${currentRole.replaceAll("_", " ")}`;
 $("adminApp").hidden = false; const allowed = modules.filter(m => (permissions[currentRole] || []).includes(m[0])); if (!allowed.length) { $("accessDenied").hidden = false; $("adminApp").hidden = true; return; } currentModule = allowed[0][0]; selectModule(currentModule);
 } catch (e) { console.error(e); $("accessDenied").hidden = false; }
});
