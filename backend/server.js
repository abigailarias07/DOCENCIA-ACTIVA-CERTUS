import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { applicationDefault, cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createApi } from "./api.js";

const { TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, FIREBASE_PROJECT_ID, FIREBASE_SERVICE_ACCOUNT_JSON,
  BOOTSTRAP_ADMIN_UID, CORS_ORIGIN, PORT = 3000 } = process.env;

if (!TURSO_DATABASE_URL || !FIREBASE_PROJECT_ID || !CORS_ORIGIN) {
  throw new Error("Faltan TURSO_DATABASE_URL, FIREBASE_PROJECT_ID o CORS_ORIGIN.");
}
if (!TURSO_DATABASE_URL.startsWith("file:") && !TURSO_AUTH_TOKEN) {
  throw new Error("Falta TURSO_AUTH_TOKEN.");
}

if (process.env.RAILWAY_ENVIRONMENT_ID && (process.env.FIREBASE_AUTH_EMULATOR_HOST
  || TURSO_DATABASE_URL.startsWith("file:") || !FIREBASE_SERVICE_ACCOUNT_JSON)) {
  throw new Error("Railway requiere Firebase real, una credencial privada y Turso remoto.");
}

const db = createClient({ url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN });
await db.executeMultiple(await readFile(new URL("./schema.sql", import.meta.url), "utf8"));
const credential = FIREBASE_SERVICE_ACCOUNT_JSON
  ? cert(JSON.parse(FIREBASE_SERVICE_ACCOUNT_JSON))
  : applicationDefault();
const identity = getAuth(initializeApp({ projectId: FIREBASE_PROJECT_ID, credential }));
createApi({ db, identity, origin: CORS_ORIGIN, bootstrap: BOOTSTRAP_ADMIN_UID })
  .listen(Number(PORT), "0.0.0.0", () => console.log("API en puerto", PORT));
