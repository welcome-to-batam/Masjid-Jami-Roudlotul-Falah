import { auth } from "./firebase-config.js";
import { signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
const form=document.getElementById("loginForm"), msg=document.getElementById("loginMessage");
form.addEventListener("submit",async e=>{e.preventDefault();msg.textContent="Memeriksa akun...";try{await signInWithEmailAndPassword(auth,document.getElementById("email").value.trim(),document.getElementById("password").value);location.href="admin.html";}catch(err){msg.textContent="Login gagal. Periksa email, password, dan status Authentication.";console.error(err);}});
