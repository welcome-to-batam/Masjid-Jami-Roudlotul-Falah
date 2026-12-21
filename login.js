import { auth } from "./firebase-config.js";
import { signInWithEmailAndPassword, onAuthStateChanged, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";

const form = document.getElementById("loginForm");
const msg = document.getElementById("loginMessage");
const btn = document.getElementById("loginBtn");

/* Jika sesi login masih tersimpan (misal baru kembali dari beranda),
   langsung masuk ke dashboard tanpa meminta email/password lagi. */
onAuthStateChanged(auth, user => {
  if (user) location.replace("admin.html");
});

form.addEventListener("submit", async e => {
  e.preventDefault();
  msg.textContent = "Memeriksa akun...";
  btn.disabled = true;
  try {
    /* Simpan sesi login secara permanen di perangkat (localStorage/IndexedDB),
       sehingga pindah halaman atau menutup tab tidak menghapus login. */
    await setPersistence(auth, browserLocalPersistence);
    await signInWithEmailAndPassword(
      auth,
      document.getElementById("email").value.trim(),
      document.getElementById("password").value
    );
    location.href = "admin.html";
  } catch (err) {
    const kode = err?.code || "";
    if (kode.includes("invalid-credential") || kode.includes("wrong-password") || kode.includes("user-not-found")) {
      msg.textContent = "Email atau password salah. Silakan periksa kembali.";
    } else if (kode.includes("too-many-requests")) {
      msg.textContent = "Terlalu banyak percobaan. Coba lagi beberapa menit lagi.";
    } else if (kode.includes("network")) {
      msg.textContent = "Koneksi internet bermasalah. Periksa jaringan Anda.";
    } else if (kode.includes("operation-not-allowed")) {
      msg.textContent = "Login email/password belum diaktifkan di Firebase Authentication.";
    } else {
      msg.textContent = "Login gagal. Periksa email, password, dan status Authentication.";
    }
    console.error(err);
    btn.disabled = false;
  }
});
