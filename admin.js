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
 ["identitas", "Profil Masjid", "Sekretaris, ketua, dan super admin. Mengatur identitas yang tampil di beranda."]
];
let currentUser = null, currentRole = "", currentModule = "berita", records = [], identitasData = null;
const permissions = {
 super_admin: modules.map(x => x[0]),
 ketua_dkm: modules.map(x => x[0]),
 sekretaris: ["berita", "kegiatan", "pengurus", "identitas"],
 bendahara: ["keuangan"],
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
 $("identitasPanel").hidden = !isIdentitas;
 $("recordPanel").hidden = isIdentitas;
 $("recordListPanel").hidden = isIdentitas;
 $("financeFields").hidden = m !== "keuangan";
 drawTabs();
 if (isIdentitas) loadIdentitas(); else loadRecords();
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
