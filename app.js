import { db } from "./firebase-config.js";
import { ref, get } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

const $ = (id) => document.getElementById(id);
const rupiah = (n) => new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(Number(n)||0);
const safe = (v="") => String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const paths = ["pengurus","kegiatan","kajian","berita","pelayanan","galeri"];

async function read(path) {
  try { const s = await get(ref(db,path)); return s.exists() ? s.val() : null; }
  catch(e) { console.warn("Gagal membaca",path,e); return null; }
}
function values(obj) { return obj ? Object.entries(obj).map(([id,v])=>({id,...v})) : []; }
function renderCards(target, items, emptyText) {
  const el=$(target); if(!el) return;
  if(!items.length){el.innerHTML=`<p class="empty">${emptyText}</p>`;return;}
  el.innerHTML=items.map(x=>`<article class="data-card">
    ${x.foto ? `<img class="card-photo" src="${x.foto}" alt="">` : ""}
    <div class="card-body">${x.tanggal?`<small class="date">${safe(x.tanggal)}</small>`:""}
    <h3>${safe(x.judul||x.nama||"Informasi")}</h3>
    ${x.jabatan?`<b class="role">${safe(x.jabatan)}</b>`:""}
    <p>${safe(x.deskripsi||x.keterangan||"")}</p>
    ${x.lokasi?`<small>📍 ${safe(x.lokasi)}</small>`:""}</div></article>`).join("");
}
async function init() {
  const identity=await read("masjid/identitas");
  if(identity){
    if(identity.nama) document.title=identity.nama;
    if(identity.logo) $("headerLogo").src=identity.logo;
    if(identity.banner) $("heroBanner").src=identity.banner;
    if(identity.alamat) $("addressText").textContent=identity.alamat;
    if(identity.maps) $("mapLink").href=identity.maps;
  }
  const results={};
  for(const p of paths) results[p]=values(await read(p)).filter(x=>x.publikasi!=="draft" && x.status!=="draft").sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
  renderCards("pengurusList",results.pengurus,"Data pengurus akan ditampilkan setelah ditambahkan oleh admin.");
  renderCards("kegiatanList",results.kegiatan,"Belum ada kegiatan yang dipublikasikan.");
  renderCards("kajianList",results.kajian,"Jadwal kajian akan ditampilkan di sini.");
  renderCards("beritaList",results.berita,"Belum ada berita atau pengumuman.");
  renderCards("pelayananList",results.pelayanan,"Informasi layanan akan ditampilkan di sini.");
  renderCards("galeriList",results.galeri,"Foto kegiatan akan ditampilkan di sini.");
  const tx=values(await read("keuangan")).filter(x=>x.status==="disetujui");
  let income=0,expense=0;
  tx.forEach(t=>{if(t.jenis==="pemasukan") income+=Number(t.nominal||0); else if(t.jenis==="pengeluaran") expense+=Number(t.nominal||0);});
  $("incomeTotal").textContent=rupiah(income); $("expenseTotal").textContent=rupiah(expense); $("balanceTotal").textContent=rupiah(income-expense);
  renderCards("financeList",tx.slice().sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)).slice(0,8).map(t=>({...t,judul:t.judul||t.keterangan,deskripsi:`${t.jenis==="pemasukan"?"Pemasukan":"Pengeluaran"} • ${rupiah(t.nominal)}`})),"Belum ada transaksi yang disetujui.");
}
init();
if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.warn));