import express from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";

const admin = "administrador";
const teacher = "docente";
const upload = multer({ limits: { fileSize: 262144, fields: 12, files: 1 } });
const fail = (status, message) => Object.assign(new Error(message), { status });
const text = (value, max, required = true) => {
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) {
    throw fail(400, "Revisa los campos del formulario.");
  }
  return value.trim();
};
const integer = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw fail(400, "Identificador inválido.");
  return id;
};
const institutional = (email) => /^[^\s@]+@certus\.edu\.pe$/i.test(email ?? "");
const youtube = (value) => {
  let url;
  try { url = new URL(text(value, 500)); } catch { throw fail(400, "Enlace de YouTube inválido."); }
  const host = url.hostname.toLowerCase();
  const match = host === "youtu.be" ? url.pathname.slice(1)
    : ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)
      ? url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)$/)?.[1] : null;
  if (url.protocol !== "https:" || !/^[\w-]{11}$/.test(match ?? "")) {
    throw fail(400, "Enlace de YouTube inválido.");
  }
  return "https://www.youtube.com/watch?v=" + match;
};

export function createApi({ db, identity, origin, bootstrap }) {
  const app = express();
  app.disable("x-powered-by");
  const sql = (q, ...args) => db.execute({ sql: q, args });
  const one = async (q, ...args) => (await sql(q, ...args)).rows[0];
  const ok = (res, data = {}) => res.json({ exito: true, ...data });
  const administrator = (req, res, next) => {
    if (req.user.rol !== admin) throw fail(403, "Acceso administrativo requerido.");
    next();
  };
  const courseAccess = async (user, course) => {
    const row = await one(`SELECT c.* FROM capacitaciones c WHERE c.id = ?
      AND (? = 'administrador' OR (c.estado = 'abierto' AND EXISTS (
        SELECT 1 FROM asignaciones WHERE curso_id = c.id AND usuario_id = ?)))`, course, user.rol, user.id);
    if (!row) throw fail(404, "Capacitación no disponible.");
    return row;
  };
  function readLessons(body, editing = false) {
    if (body.clases === undefined) return null;
    let lessons;
    try { lessons = JSON.parse(body.clases); }
    catch { throw fail(400, "La lista de clases no es valida."); }
    if (!Array.isArray(lessons) || !lessons.length || lessons.length > 100) {
      throw fail(400, "Incluye entre 1 y 100 clases.");
    }
    const ids = new Set();
    return lessons.map(lesson => {
      if (!lesson || typeof lesson !== "object") throw fail(400, "Clase invalida.");
      const id = editing && lesson.id != null ? integer(lesson.id) : null;
      if (id && ids.has(id)) throw fail(400, "Hay clases repetidas.");
      if (id) ids.add(id);
      return { id, titulo: text(lesson.titulo, 150), video: youtube(lesson.video) };
    });
  }

  const courseFields = (body, video) => {
    const estado = text(body.estado, 20);
    if (!["abierto", "cerrado"].includes(estado)) throw fail(400, "Estado inválido.");
    return [text(body.titulo, 150), text(body.descripcion, 4000), video, estado,
      text(body.destinatario ?? "", 80, false)];
  };
  const saveImage = async (file) => {
    if (!file) return null;
    const bytes = file.buffer;
    const mime = bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ? "image/png"
      : bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex")) ? "image/jpeg"
        : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" ? "image/webp" : null;
    if (!mime) throw fail(400, "Solo se admiten imágenes PNG, JPEG o WebP.");
    return Number((await sql("INSERT INTO archivos(mime,contenido) VALUES (?,?)", mime, bytes)).lastInsertRowid);
  };
  const photo = (req, id) => id == null ? null : `${req.protocol}://${req.get("host")}/api/archivos/${id}`;
  const profile = (req, user) => ({ ...user, foto: photo(req, user.foto) });
  const courseView = (req, course) => ({ ...course, portada: photo(req, course.portada) });
  if (process.env.RAILWAY_ENVIRONMENT_ID) app.set("trust proxy", 1);
  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.vary("Origin");
    const allowed = origin.split(",").map((item) => item.trim()).includes(req.get("origin"));
    if (req.get("origin") && !allowed) return next(fail(403, "Origen no autorizado."));
    if (allowed) res.set({
      "Access-Control-Allow-Origin": req.get("origin"),
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS"
    });
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });
  app.get("/api/health", async (req, res) => {
    await sql("SELECT 1");
    ok(res);
  });
  app.use(express.json({ limit: "32kb" }));
  app.use("/api", async (req, res, next) => {
    let decoded;
    try { decoded = await identity.verifyIdToken(req.get("authorization")?.match(/^Bearer (\S+)$/)?.[1], true); }
    catch { throw fail(401, "Inicia sesión para continuar."); }
    if (!institutional(decoded.email)) throw fail(403, "Se requiere una cuenta institucional.");
    req.user = await one("SELECT * FROM usuarios WHERE id = ?", decoded.uid);
    if (!req.user && bootstrap && decoded.uid === bootstrap) {
      await sql("INSERT INTO usuarios(id,correo,nombre,rol) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING",
        decoded.uid, decoded.email.toLowerCase(), String(decoded.name || decoded.email).slice(0, 120), admin);
      req.user = await one("SELECT * FROM usuarios WHERE id = ?", decoded.uid);
    }
    if (!req.user?.activo) throw fail(403, "La cuenta no está habilitada.");
    next();
  });

  app.get("/api/me", (req, res) => ok(res, { usuario: profile(req, req.user) }));
  app.get("/api/usuarios/:id", async (req, res) => {
    if (req.user.id !== req.params.id && req.user.rol !== admin) throw fail(403, "Acceso denegado.");
    const user = await one("SELECT * FROM usuarios WHERE id = ?", req.params.id);
    if (!user) throw fail(404, "Usuario no encontrado.");
    ok(res, { usuario: profile(req, user) });
  });
  app.put("/api/usuarios/:id/foto", upload.single("foto"), async (req, res) => {
    if (req.user.id !== req.params.id && req.user.rol !== admin) throw fail(403, "Acceso denegado.");
    const user = await one("SELECT foto FROM usuarios WHERE id = ?", req.params.id);
    if (!user) throw fail(404, "Usuario no encontrado.");
    if (!req.file) throw fail(400, "Selecciona una imagen.");
    const image = await saveImage(req.file);
    await sql("UPDATE usuarios SET foto = ? WHERE id = ?", image, req.params.id);
    if (user.foto != null) await sql("DELETE FROM archivos WHERE id = ? AND NOT EXISTS (SELECT 1 FROM usuarios WHERE foto = ?)", user.foto, user.foto);
    ok(res, { fotoUrl: photo(req, image) });
  });
  app.get("/api/archivos/:id", async (req, res) => {
    const id = integer(req.params.id);
    const file = await one(`SELECT a.* FROM archivos a WHERE a.id = ? AND (
      EXISTS (SELECT 1 FROM usuarios WHERE foto = a.id AND (id = ? OR ? = 'administrador'))
      OR EXISTS (SELECT 1 FROM capacitaciones c WHERE c.portada = a.id AND
        (? = 'administrador' OR (c.estado = 'abierto' AND EXISTS (
          SELECT 1 FROM asignaciones WHERE curso_id = c.id AND usuario_id = ?)))) )`,
    id, req.user.id, req.user.rol, req.user.rol, req.user.id);
    if (!file) throw fail(404, "Imagen no disponible.");
    res.set("Cache-Control", "private, no-store").type(file.mime).send(Buffer.from(file.contenido));
  });

  app.get("/api/docentes", administrator, async (req, res) => {
    const rows = (await sql("SELECT * FROM usuarios WHERE rol = ? ORDER BY nombre", teacher)).rows;
    ok(res, { docentes: rows.map((row) => profile(req, row)) });
  });
  app.post("/api/docentes", administrator, async (req, res) => {
    const nombre = text(req.body.nombre, 120);
    const correo = text(req.body.correo, 254).toLowerCase();
    const dni = text(req.body.dni ?? "", 24, false);
    const categoria = text(req.body.categoria ?? "", 32, false);
    const password = req.body.password;
    if (!institutional(correo) || typeof password !== "string" || password.length < 8 || password.length > 128) {
      throw fail(400, "Usa un correo institucional y una contraseña de 8 a 128 caracteres.");
    }
    if (await one("SELECT id FROM usuarios WHERE correo = ?", correo)) throw fail(409, "El correo ya está registrado.");
    let record;
    try { record = await identity.createUser({ email: correo, password, displayName: nombre, disabled: true }); }
    catch (error) {
      if (error.code === "auth/email-already-exists") throw fail(409, "El correo ya está registrado en Firebase.");
      throw error;
    }
    try {
      await sql("INSERT INTO usuarios(id,correo,nombre,dni,categoria,rol) VALUES (?,?,?,?,?,?)", record.uid, correo, nombre, dni, categoria, teacher);
    } catch (error) {
      try {
        if (!await one("SELECT id FROM usuarios WHERE id = ?", record.uid)) await identity.deleteUser(record.uid);
      } catch { console.error("No se pudo reconciliar un alta de Firebase."); }
      throw error;
    }
    try { await identity.updateUser(record.uid, { disabled: false }); }
    catch { throw fail(503, "El perfil se guardó. Habilita la cuenta desde el listado."); }
    res.status(201);
    ok(res, { id: record.uid });
  });

  const progressQuery = `SELECT c.id,c.titulo,c.portada,c.descripcion,
    COUNT(l.id) AS total, COUNT(p.clase_id) AS hechas,
    CASE WHEN COUNT(l.id) = 0 THEN 0 ELSE CAST(100 * COUNT(p.clase_id) / COUNT(l.id) AS INTEGER) END AS progreso
    FROM asignaciones a JOIN capacitaciones c ON c.id = a.curso_id
    LEFT JOIN clases l ON l.curso_id = c.id
    LEFT JOIN progreso p ON p.clase_id = l.id AND p.curso_id = c.id AND p.usuario_id = a.usuario_id
    WHERE a.usuario_id = ?`;
  const progress = async (uid, onlyActive) => (await sql(
    progressQuery + (onlyActive ? " AND c.estado = 'abierto'" : "") + " GROUP BY c.id ORDER BY c.titulo", uid)).rows;
  app.get("/api/docentes/:id", administrator, async (req, res) => {
    const user = await one("SELECT * FROM usuarios WHERE id = ? AND rol = ?", req.params.id, teacher);
    if (!user) throw fail(404, "Docente no encontrado.");
    const courses = await progress(user.id, false);
    ok(res, { docente: profile(req, user), capacitaciones: courses.map((c) => ({
      ...c, porcentaje: c.progreso, imagen: photo(req, c.portada),
      estado: c.progreso === 100 ? "culminada" : c.progreso ? "progreso" : "asignada"
    })) });
  });
  app.patch("/api/docentes/:id", administrator, async (req, res) => {
    const nombre = text(req.body.nombre, 120);
    const dni = text(req.body.dni ?? "", 24, false);
    if (!(await sql("UPDATE usuarios SET nombre = ?, dni = ? WHERE id = ? AND rol = ?", nombre, dni, req.params.id, teacher)).rowsAffected) {
      throw fail(404, "Docente no encontrado.");
    }
    ok(res);
  });
  app.patch("/api/docentes/:id/estado", administrator, async (req, res) => {
    const activo = req.body.activo;
    if (![0, 1].includes(activo)) throw fail(400, "Estado inválido.");
    if (!await one("SELECT id FROM usuarios WHERE id = ? AND rol = ?", req.params.id, teacher)) {
      throw fail(404, "Docente no encontrado.");
    }
    if (!activo) await sql("UPDATE usuarios SET activo = 0 WHERE id = ?", req.params.id);
    await identity.updateUser(req.params.id, { disabled: !activo });
    if (activo) await sql("UPDATE usuarios SET activo = 1 WHERE id = ?", req.params.id);
    ok(res);
  });

  app.get("/api/capacitaciones", async (req, res) => {
    const rows = req.user.rol === admin ? (await sql("SELECT * FROM capacitaciones ORDER BY id DESC")).rows
      : await progress(req.user.id, true);
    ok(res, { capacitaciones: rows.map((row) => courseView(req, row)) });
  });
  app.post("/api/capacitaciones", administrator, upload.single("portada"), async (req, res) => {
    const lessons = readLessons(req.body) ?? [{ titulo: text(req.body.titulo, 150), video: youtube(req.body.video) }];
    const fields = courseFields(req.body, lessons[0].video);
    const image = await saveImage(req.file);
    const transaction = await db.transaction("write");
    let id;
    try {
      const result = await transaction.execute({
        sql: `INSERT INTO capacitaciones(titulo,descripcion,video_url,estado,destinatario,portada,creador_id)
          VALUES (?,?,?,?,?,?,?)`, args: [...fields, image, req.user.id]
      });
      id = Number(result.lastInsertRowid);
      await transaction.batch(lessons.map((lesson, index) => ({
        sql: "INSERT INTO clases(curso_id,orden,titulo,video_url) VALUES (?,?,?,?)",
        args: [id, index + 1, lesson.titulo, lesson.video]
      })));
      await transaction.execute({
        sql: `INSERT INTO asignaciones(usuario_id,curso_id)
          SELECT id,? FROM usuarios WHERE rol='docente' AND activo=1 AND (?='todos' OR categoria=?)`,
        args: [id, fields[4], fields[4]]
      });
      if (req.body.enviarNotificacion === "1") {
        await transaction.execute({
          sql: `INSERT INTO notificaciones(usuario_id,curso_id,mensaje)
            SELECT usuario_id,curso_id,? FROM asignaciones WHERE curso_id=?`,
          args: ["Nueva capacitación: " + fields[0], id]
        });
      }
      await transaction.commit();
    } finally { transaction.close(); }
    res.status(201);
    ok(res, { id });
  });
  app.put("/api/capacitaciones/:id", administrator, upload.single("portada"), async (req, res) => {
    const id = integer(req.params.id);
    const lessons = readLessons(req.body, true);
    const previo = await courseAccess(req.user, id);
    const fields = courseFields(req.body, lessons ? previo.video_url : youtube(req.body.video));
    const image = await saveImage(req.file);
    const transaction = await db.transaction("write");
    try {
      await transaction.execute({
        sql: `UPDATE capacitaciones SET titulo=?,descripcion=?,video_url=?,estado=?,destinatario=?,portada=COALESCE(?,portada)
          WHERE id=?`, args: [...fields, image, id]
      });
      if (lessons) {
        for (const lesson of lessons) {
          if (lesson.id) {
            const result = await transaction.execute({
              sql: "UPDATE clases SET titulo=?,video_url=? WHERE curso_id=? AND id=?",
              args: [lesson.titulo, lesson.video, id, lesson.id]
            });
            if (!result.rowsAffected) throw fail(400, "Una clase no pertenece a esta capacitación.");
          } else {
            await transaction.execute({
              sql: `INSERT INTO clases(curso_id,orden,titulo,video_url)
                SELECT ?,COALESCE(MAX(orden),0)+1,?,? FROM clases WHERE curso_id=?`,
              args: [id, lesson.titulo, lesson.video, id]
            });
          }
        }
        await transaction.execute({
          sql: `UPDATE capacitaciones SET video_url=(SELECT video_url FROM clases WHERE curso_id=? ORDER BY orden LIMIT 1)
            WHERE id=?`, args: [id, id]
        });
      } else if (previo.video_url !== fields[2]) {
        await transaction.execute({
          sql: "UPDATE clases SET video_url=? WHERE curso_id=? AND orden=1 AND video_url=?",
          args: [fields[2], id, previo.video_url]
        });
      }
      if (image && previo.portada) await transaction.execute({
        sql: "DELETE FROM archivos WHERE id=? AND NOT EXISTS (SELECT 1 FROM capacitaciones WHERE portada=?)",
        args: [previo.portada, previo.portada]
      });
      await transaction.commit();
    } finally { transaction.close(); }
    ok(res);
  });
  app.delete("/api/capacitaciones/:id", administrator, async (req, res) => {
    const id = integer(req.params.id);
    const transaction = await db.transaction("write");
    try {
      const { rows: [curso] } = await transaction.execute({
        sql: `SELECT portada, EXISTS (SELECT 1 FROM progreso WHERE curso_id = ?) OR
          EXISTS (SELECT 1 FROM constancias WHERE curso_id = ?) AS tiene_historial
          FROM capacitaciones WHERE id = ?`,
        args: [id, id, id]
      });
      if (!curso) throw fail(404, "Capacitación no encontrada.");
      if (curso.tiene_historial) {
        throw fail(409, "Esta capacitación tiene progreso o constancias. Puedes cerrarla desde Editar para conservar el historial.");
      }
      await transaction.batch([
        { sql: "DELETE FROM notificaciones WHERE curso_id = ?", args: [id] },
        { sql: "DELETE FROM visualizaciones WHERE curso_id = ?", args: [id] },
        { sql: "DELETE FROM asignaciones WHERE curso_id = ?", args: [id] },
        { sql: "DELETE FROM clases WHERE curso_id = ?", args: [id] },
        { sql: "DELETE FROM capacitaciones WHERE id = ?", args: [id] },
        { sql: `DELETE FROM archivos WHERE id = ?
          AND NOT EXISTS (SELECT 1 FROM capacitaciones WHERE portada = ?)
          AND NOT EXISTS (SELECT 1 FROM usuarios WHERE foto = ?)`,
          args: [curso.portada, curso.portada, curso.portada] }
      ]);
      await transaction.commit();
    } finally { transaction.close(); }
    ok(res);
  });
  app.get("/api/capacitaciones/:id", async (req, res) => {
    const id = integer(req.params.id);
    const course = await courseAccess(req.user, id);
    const lessons = (await sql(`SELECT l.*, p.fecha AS completada FROM clases l LEFT JOIN progreso p
      ON p.clase_id = l.id AND p.curso_id = l.curso_id AND p.usuario_id = ?
      WHERE l.curso_id = ? ORDER BY l.orden`, req.user.id, id)).rows;
    ok(res, { curso: courseView(req, course), clases: lessons });
  });
  app.post("/api/capacitaciones/:id/clases", administrator, async (req, res) => {
    const id = integer(req.params.id);
    await courseAccess(req.user, id);
    await sql(`INSERT INTO clases(curso_id,orden,titulo,video_url)
      SELECT ?,COALESCE(MAX(orden),0)+1,?,? FROM clases WHERE curso_id = ?`,
    id, text(req.body.titulo, 150), youtube(req.body.video), id);
    ok(res);
  });
  app.put("/api/capacitaciones/:id/clases/:clase", administrator, async (req, res) => {
    const result = await sql("UPDATE clases SET titulo = ?, video_url = ? WHERE curso_id = ? AND id = ?",
      text(req.body.titulo, 150), youtube(req.body.video), integer(req.params.id), integer(req.params.clase));
    if (!result.rowsAffected) throw fail(404, "Clase no encontrada.");
    ok(res);
  });
  app.post("/api/capacitaciones/:id/asignaciones", administrator, async (req, res) => {
    const course = await courseAccess(req.user, integer(req.params.id));
    const uid = text(req.body.usuarioId, 128);
    if (!await one("SELECT id FROM usuarios WHERE id = ? AND rol = ? AND activo = 1", uid, teacher)) {
      throw fail(404, "Docente no disponible.");
    }
    await db.batch([
      { sql: `INSERT INTO notificaciones(usuario_id,curso_id,mensaje)
        SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM asignaciones WHERE usuario_id=? AND curso_id=?)`,
      args: [uid, course.id, "Capacitación asignada: " + course.titulo, uid, course.id] },
      { sql: "INSERT OR IGNORE INTO asignaciones(usuario_id,curso_id) VALUES (?,?)", args: [uid, course.id] }
    ], "write");
    ok(res);
  });
  app.post("/api/capacitaciones/:id/visualizar", async (req, res) => {
    const course = await courseAccess(req.user, integer(req.params.id));
    if (req.user.rol === teacher) await sql("INSERT OR IGNORE INTO visualizaciones(usuario_id,curso_id) VALUES (?,?)", req.user.id, course.id);
    ok(res);
  });
  app.get("/api/capacitaciones/:id/visualizaciones", administrator, async (req, res) => {
    const rows = (await sql(`SELECT u.nombre,u.correo,v.fecha FROM visualizaciones v JOIN usuarios u
      ON u.id = v.usuario_id WHERE curso_id = ? ORDER BY v.fecha DESC`, integer(req.params.id))).rows;
    ok(res, { visualizaciones: rows });
  });
  app.put("/api/capacitaciones/:id/clases/:clase/progreso", async (req, res) => {
    if (req.user.rol !== teacher) throw fail(403, "Solo para docentes.");
    const course = await courseAccess(req.user, integer(req.params.id));
    const lesson = await one("SELECT id FROM clases WHERE id = ? AND curso_id = ?", integer(req.params.clase), course.id);
    if (!lesson) throw fail(404, "Clase no encontrada.");
    await sql("INSERT OR IGNORE INTO progreso(usuario_id,curso_id,clase_id) VALUES (?,?,?)", req.user.id, course.id, lesson.id);
    ok(res);
  });
  app.post("/api/capacitaciones/:id/notificaciones", administrator, async (req, res) => {
    const course = await courseAccess(req.user, integer(req.params.id));
    const mensaje = text(req.body.mensaje, 500);
    await sql(`INSERT INTO notificaciones(usuario_id,curso_id,mensaje)
      SELECT usuario_id,curso_id,? FROM asignaciones a JOIN usuarios u ON u.id=a.usuario_id
      WHERE a.curso_id=? AND u.activo=1`, mensaje, course.id);
    ok(res);
  });
  app.patch("/api/me", async (req, res) => {
    await sql("UPDATE usuarios SET nombre=?,dni=? WHERE id=?", text(req.body.nombre, 120),
      text(req.body.dni ?? "", 24, false), req.user.id);
    ok(res);
  });
  app.get("/api/notificaciones", async (req, res) => ok(res, { notificaciones: (await sql(
    "SELECT id,curso_id,mensaje,fecha,leida FROM notificaciones WHERE usuario_id = ? ORDER BY id DESC", req.user.id)).rows }));
  app.patch("/api/notificaciones/:id", async (req, res) => {
    if (!(await sql("UPDATE notificaciones SET leida=1 WHERE id=? AND usuario_id=?", integer(req.params.id), req.user.id)).rowsAffected) {
      throw fail(404, "Notificación no encontrada.");
    }
    ok(res);
  });
  app.post("/api/capacitaciones/:id/constancia", async (req, res) => {
    if (req.user.rol !== teacher) throw fail(403, "Solo para docentes.");
    const id = integer(req.params.id);
    await sql(`INSERT OR IGNORE INTO constancias(codigo,usuario_id,curso_id,nombre,titulo)
      SELECT ?,a.usuario_id,c.id,?,c.titulo FROM asignaciones a JOIN capacitaciones c ON c.id = a.curso_id
      WHERE a.usuario_id=? AND a.curso_id=? AND EXISTS (SELECT 1 FROM clases WHERE curso_id=c.id)
      AND NOT EXISTS (SELECT 1 FROM clases l WHERE l.curso_id=c.id AND NOT EXISTS
        (SELECT 1 FROM progreso p WHERE p.usuario_id=a.usuario_id AND p.curso_id=c.id AND p.clase_id=l.id))`,
    randomUUID(), req.user.nombre, req.user.id, id);

    const certificate = await one(`SELECT co.codigo, co.usuario_id, co.curso_id, co.fecha,
      u.nombre AS nombre, c.titulo AS titulo
      FROM constancias co
      JOIN usuarios u ON u.id = co.usuario_id
      JOIN capacitaciones c ON c.id = co.curso_id
      WHERE co.usuario_id=? AND co.curso_id=?
      AND NOT EXISTS (SELECT 1 FROM clases l WHERE l.curso_id=co.curso_id AND NOT EXISTS
        (SELECT 1 FROM progreso p WHERE p.usuario_id=co.usuario_id AND p.curso_id=l.curso_id AND p.clase_id=l.id))`,
    req.user.id, id);

    if (!certificate) throw fail(409, "Completa todas las clases para obtener la constancia.");
    ok(res, { constancia: certificate });
  });

  app.use((req, res, next) => next(fail(404, "Ruta no encontrada.")));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error instanceof multer.MulterError ? 400 : Number(error.status) || 500;
    if (status >= 500) console.error(req.method, status, error.code ?? error.name);
    res.status(status).json({ exito: false, mensaje: error instanceof multer.MulterError
      ? "La imagen debe pesar como máximo 256 KB." : status >= 500 && status !== 503
        ? "No se pudo completar la operación." : error.message });
  });
  return app;
}