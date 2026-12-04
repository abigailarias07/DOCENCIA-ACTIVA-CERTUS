import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { connectAuthEmulator, getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCAG-mjM-j8xQS18VuqSQzcC1iSYaNPiVU",
  authDomain: "docencia-activa-certus.firebaseapp.com",
  projectId: "docencia-activa-certus",
  messagingSenderId: "972536389589",
  appId: "1:972536389589:web:52780515f069512a79275c"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

if (["localhost", "127.0.0.1"].includes(location.hostname)) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099");
}
