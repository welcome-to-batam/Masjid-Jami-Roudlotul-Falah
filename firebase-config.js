import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyBoxVFmyZFTpAEwYrDoxPYJAhHFFYpULDI",
  authDomain: "masjid-jami-roudlotul-falah.firebaseapp.com",
  databaseURL: "https://masjid-jami-roudlotul-falah-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "masjid-jami-roudlotul-falah",
  storageBucket: "masjid-jami-roudlotul-falah.firebasestorage.app",
  messagingSenderId: "598611121359",
  appId: "1:598611121359:web:297d1c1191cd4066f0d3ba"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);
export { app };