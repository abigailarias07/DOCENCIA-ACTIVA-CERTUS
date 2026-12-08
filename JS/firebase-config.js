import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { connectAuthEmulator, getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCAG-mjM-j8xQS18VuqSQzcC1iSYaNPiVU",
  authDomain: "docencia-activa-certus.firebaseapp.com",
  projectId: "docencia-activa-certus",
  messagingSenderId: "972536389589",
  appId: "1:972536389589:web:52780515f069512a79275c"
};

const local = ["localhost", "127.0.0.1"].includes(location.hostname);
const modo = new URLSearchParams(location.search).get("emulador");
if (local && (modo === "1" || modo === "0")) {
  sessionStorage.setItem("certus-emulador", modo);
}
export const usarEmulador = local && sessionStorage.getItem("certus-emulador") === "1";
const app = usarEmulador ? initializeApp(firebaseConfig, "certus-emulador") : initializeApp(firebaseConfig);
export const auth = getAuth(app);

if (usarEmulador) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099");
}
