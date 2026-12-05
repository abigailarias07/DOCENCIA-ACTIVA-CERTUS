import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createClient } from "@libsql/client";
import { createApi } from "./api.js";

test("roles, assignments, images, notifications and durable completion", async t => {
  const dir = await mkdtemp(join(tmpdir(), "certus-test-"));
  const url = new URL("file:///" + join(dir, "test.db").replaceAll("\\", "/")).href;
  let db = createClient({ url });
  const schema = await readFile(new URL("./schema.sql", import.meta.url), "utf8");
  await db.executeMultiple(schema);
  const users = new Map([["admin", { uid: "admin", email: "admin@certus.edu.pe" }]]);
  const identity = {
    async verifyIdToken(token) {
      const user = users.get(token);
      if (!user || user.disabled) throw Error("invalid");
      return user;
    },
    async createUser(user) {
      const uid = user.email.split("@")[0];
      users.set(uid, { ...user, uid });
      return { uid };
    },
    async updateUser(uid, changes) { Object.assign(users.get(uid), changes); },
    async deleteUser(uid) { users.delete(uid); }
  };
  let server;
  let base;
  async function start() {
    server = createApi({ db, identity, origin: "https://docencia-activa-certus.web.app", bootstrap: "admin" })
      .listen(0, "127.0.0.1");
    await once(server, "listening");
    base = "http://127.0.0.1:" + server.address().port;
  }
  function close() { return new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
  t.after(async () => { if (server?.listening) await close(); db.close(); await rm(dir, { recursive: true, force: true }).catch(error => { if (error.code !== "EBUSY") throw error; }); });
  await start();
  async function request(path, expected, token, method = "GET", body, origin) {
    const headers = {};
    if (token) headers.Authorization = "Bearer " + token;
    if (origin) headers.Origin = origin;
    if (body && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    const response = await fetch(base + "/api" + path, { method, headers, body });
    const result = response.headers.get("content-type")?.includes("application/json")
      ? await response.json() : Buffer.from(await response.arrayBuffer());
    assert.equal(response.status, expected, path + " " + JSON.stringify(result));
    return result;
  }
  await request("/health", 200);
  await request("/me", 401);
  await request("/me", 403, "admin", "GET", undefined, "https://otro.invalid");
  assert.equal((await request("/me", 200, "admin")).usuario.rol, "administrador");
  for (const name of ["docente", "otro"]) {
    await request("/docentes", 201, "admin", "POST", {
      nombre: name, correo: name + "@certus.edu.pe", dni: "12345678", password: "Temporal!29", categoria: "tic"
    });
  }
  await request("/docentes", 403, "docente");
  await request("/usuarios/otro", 403, "docente");
  const form = new FormData();
  for (const [key, value] of Object.entries({
    titulo: "Excel", descripcion: "Curso de prueba", video: "https://youtu.be/dQw4w9WgXcQ",
    estado: "abierto", destinatario: "administrador"
  })) form.set(key, value);
  const legacy = await request("/capacitaciones", 201, "admin", "POST", form);
  assert.equal((await request("/capacitaciones/" + legacy.id, 200, "admin")).clases.length, 1);
  const removable = "/capacitaciones/" + legacy.id;
  await request(removable + "/asignaciones", 200, "admin", "POST", { usuarioId: "docente" });
  await request(removable + "/visualizar", 200, "docente", "POST");
  await request(removable, 403, "docente", "DELETE");
  await request(removable, 401, undefined, "DELETE");
  const preflight = await fetch(base + "/api" + removable, { method: "OPTIONS", headers: {
    Origin: "https://docencia-activa-certus.web.app", "Access-Control-Request-Method": "DELETE"
  } });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("access-control-allow-methods"), /DELETE/);
  await request(removable, 200, "admin", "DELETE");
  await request(removable, 404, "admin", "GET");
  await request(removable, 404, "admin", "DELETE");
  for (const table of ["clases", "asignaciones", "visualizaciones", "notificaciones"]) {
    assert.equal((await db.execute({ sql: "SELECT COUNT(*) AS total FROM " + table + " WHERE curso_id=?", args: [legacy.id] })).rows[0].total, 0);
  }
  const video = "https://youtu.be/M7lc1UVf-VE";
  form.delete("video");
  form.set("clases", JSON.stringify([
    { titulo: "Fundamentos", video },
    { titulo: "Practica", video: "https://youtu.be/dQw4w9WgXcQ" }
  ]));
  const { id } = await request("/capacitaciones", 201, "admin", "POST", form);
  const course = "/capacitaciones/" + id;
  await request(course, 404, "docente");
  await request(course + "/asignaciones", 200, "admin", "POST", { usuarioId: "docente" });
  await request(course + "/asignaciones", 200, "admin", "POST", { usuarioId: "docente" });
  const initial = (await request(course, 200, "docente")).clases;
  assert.deepEqual(initial.map(clase => clase.titulo), ["Fundamentos", "Practica"]);
  assert.notEqual(initial[0].video_url, initial[1].video_url);
  const complete = clase => request(course + "/clases/" + clase.id + "/progreso", 200, "docente", "PUT");
  await complete(initial[0]);
  await request(course, 409, "admin", "DELETE");
  assert.equal((await request("/capacitaciones", 200, "docente")).capacitaciones[0].progreso, 50);
  await close();
  db.close();
  db = createClient({ url });
  await start();
  const recovered = (await request(course, 200, "docente")).clases;
  assert.ok(recovered[0].completada);
  assert.equal(recovered[1].completada, null);
  form.set("titulo", "Excel editado");
  form.set("clases", JSON.stringify([{ id: 999999, titulo: "Ajena", video }]));
  await request(course, 400, "admin", "PUT", form);
  assert.equal((await request(course, 200, "admin")).curso.titulo, "Excel");
  form.set("clases", JSON.stringify([
    { id: initial[0].id, titulo: "Fundamentos editados", video },
    { titulo: "Ejercicio", video },
    { titulo: "Cierre", video }
  ]));
  await request(course, 200, "admin", "PUT", form);
  assert.equal((await request("/capacitaciones", 200, "docente")).capacitaciones[0].progreso, 25);
  await request(course, 404, "otro");
  const { clases } = await request(course, 200, "docente");
  assert.deepEqual(clases.map(clase => clase.titulo), ["Fundamentos editados", "Practica", "Ejercicio", "Cierre"]);
  assert.equal(clases[0].id, initial[0].id);
  assert.ok(clases[0].completada);
  await request(course + "/constancia", 409, "docente", "POST");
  await request(course + "/visualizar", 200, "docente", "POST");
  assert.equal((await request(course + "/visualizaciones", 200, "admin")).visualizaciones.length, 1);
  for (const clase of clases.slice(1, -1)) await complete(clase);
  assert.equal((await request("/capacitaciones", 200, "docente")).capacitaciones[0].progreso, 75);
  await request(course + "/constancia", 409, "docente", "POST");
  await complete(clases.at(-1));
  const { notificaciones } = await request("/notificaciones", 200, "docente");
  assert.equal(notificaciones.length, 1);
  await request("/notificaciones/" + notificaciones[0].id, 404, "otro", "PATCH");
  await request("/notificaciones/" + notificaciones[0].id, 200, "docente", "PATCH");
  const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2sAAAAASUVORK5CYII=", "base64");
  const photo = new FormData();
  photo.set("foto", new Blob([image], { type: "image/png" }), "perfil.png");
  const { fotoUrl } = await request("/usuarios/docente/foto", 200, "docente", "PUT", photo);
  const asset = new URL(fotoUrl).pathname.slice(4);
  assert.deepEqual(await request(asset, 200, "docente"), image);
  await request(asset, 404, "otro");
  const first = await request(course + "/constancia", 200, "docente", "POST");
  await close();
  db.close();
  db = createClient({ url });
  await db.executeMultiple(schema);
  await start();
  const second = await request(course + "/constancia", 200, "docente", "POST");
  assert.equal(first.constancia.codigo, second.constancia.codigo);
  await request(course + "/clases", 200, "admin", "POST", { titulo: "Anexo posterior", video });
  await request(course + "/constancia", 409, "docente", "POST");
  const updated = (await request(course, 200, "docente")).clases;
  await complete(updated.at(-1));
  assert.equal((await request(course + "/constancia", 200, "docente", "POST")).constancia.codigo, first.constancia.codigo);
  assert.equal((await request("/capacitaciones", 200, "docente")).capacitaciones[0].progreso, 100);
  form.set("estado", "cerrado");
  form.delete("clases");
  form.set("video", video);
  await request(course, 200, "admin", "PUT", form);
  assert.equal((await request(course, 200, "admin")).curso.estado, "cerrado");
  assert.equal((await request(course + "/constancia", 200, "docente", "POST")).constancia.codigo, first.constancia.codigo);
  await db.execute({ sql: "DELETE FROM progreso WHERE curso_id=?", args: [id] });
  await request(course, 409, "admin", "DELETE");
  assert.equal((await db.execute({ sql: "SELECT codigo FROM constancias WHERE curso_id=?", args: [id] })).rows[0].codigo, first.constancia.codigo);
  await request("/docentes/docente/estado", 200, "admin", "PATCH", { activo: 0 });
  await request("/me", 401, "docente");
  await request("/docentes/docente/estado", 200, "admin", "PATCH", { activo: 1 });
  await request("/me", 200, "docente");
});
