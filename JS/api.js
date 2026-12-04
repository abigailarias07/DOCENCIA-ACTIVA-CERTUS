import { auth } from "./firebase-config.js";

const productionApi = "https://api-production-b830a915.up.railway.app";
const base = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "http://localhost:3000" : productionApi;

export async function solicitud(path, options = {}) {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error("Inicia sesión para continuar.");
  if (!base) throw new Error("La API pública todavía no está configurada.");
  const headers = new Headers(options.headers);
  headers.set("Authorization", "Bearer " + await auth.currentUser.getIdToken());
  return fetch(new URL(path, base), { ...options, headers });
}

export async function datos(path, options) {
  const response = await solicitud(path, options);
  const body = await response.json();
  if (!response.ok || !body.exito) {
    throw Object.assign(new Error(body.mensaje || "No se pudo completar la operación."), { status: response.status });
  }
  return body;
}

export async function exigirRol(rol) {
  const { usuario } = await datos("/api/me");
  if (usuario.rol !== rol) throw new Error("No tienes acceso a este portal.");
  return usuario;
}

export async function imagenPrivada(img, url) {
  if (!img || !url) return;
  try {
    const path = new URL(url).pathname;
    if (!/^\/api\/archivos\/\d+$/.test(path)) return;
    const response = await solicitud(path);
    if (!response.ok) return;
    const objectUrl = URL.createObjectURL(await response.blob());
    img.addEventListener("load", () => URL.revokeObjectURL(objectUrl), { once: true });
    img.addEventListener("error", () => URL.revokeObjectURL(objectUrl), { once: true });
    img.src = objectUrl;
  } catch { /* Se conserva la imagen predeterminada. */ }
}

export const json = (method, value) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(value)
});

export async function solicitarAdmin() {
  try { return await exigirRol("administrador"); }
  catch (error) {
    if (error.status !== 401 && error.status !== 403 && auth.currentUser) alert(error.message);
    location.replace("login.html");
    return null;
  }
}
