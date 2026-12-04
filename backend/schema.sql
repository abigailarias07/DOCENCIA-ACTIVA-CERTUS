CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY,
  correo TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nombre TEXT NOT NULL,
  dni TEXT NOT NULL DEFAULT '',
  categoria TEXT NOT NULL DEFAULT '',
  rol TEXT NOT NULL CHECK (rol IN ('administrador', 'docente')),
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  foto INTEGER REFERENCES archivos(id)
);
CREATE TABLE IF NOT EXISTS archivos (
  id INTEGER PRIMARY KEY,
  mime TEXT NOT NULL,
  contenido BLOB NOT NULL CHECK (length(contenido) <= 262144)
);
CREATE TABLE IF NOT EXISTS capacitaciones (
  id INTEGER PRIMARY KEY,
  titulo TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  video_url TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('abierto', 'cerrado')),
  destinatario TEXT NOT NULL,
  portada INTEGER REFERENCES archivos(id),
  creador_id TEXT NOT NULL REFERENCES usuarios(id)
);
CREATE TABLE IF NOT EXISTS clases (
  id INTEGER PRIMARY KEY,
  curso_id INTEGER NOT NULL REFERENCES capacitaciones(id),
  orden INTEGER NOT NULL CHECK (orden > 0),
  titulo TEXT NOT NULL,
  video_url TEXT NOT NULL,
  UNIQUE (curso_id, orden),
  UNIQUE (curso_id, id)
);
CREATE TABLE IF NOT EXISTS asignaciones (
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  curso_id INTEGER NOT NULL REFERENCES capacitaciones(id),
  fecha TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (usuario_id, curso_id)
);
CREATE TABLE IF NOT EXISTS progreso (
  usuario_id TEXT NOT NULL,
  curso_id INTEGER NOT NULL,
  clase_id INTEGER NOT NULL,
  fecha TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (usuario_id, curso_id, clase_id),
  FOREIGN KEY (usuario_id, curso_id) REFERENCES asignaciones(usuario_id, curso_id),
  FOREIGN KEY (curso_id, clase_id) REFERENCES clases(curso_id, id)
);
CREATE TABLE IF NOT EXISTS visualizaciones (
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  curso_id INTEGER NOT NULL REFERENCES capacitaciones(id),
  fecha TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (usuario_id, curso_id)
);
CREATE TABLE IF NOT EXISTS notificaciones (
  id INTEGER PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  curso_id INTEGER REFERENCES capacitaciones(id),
  mensaje TEXT NOT NULL,
  fecha TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  leida INTEGER NOT NULL DEFAULT 0 CHECK (leida IN (0, 1))
);
CREATE TABLE IF NOT EXISTS constancias (
  codigo TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL,
  curso_id INTEGER NOT NULL,
  nombre TEXT NOT NULL,
  titulo TEXT NOT NULL,
  fecha TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (usuario_id, curso_id),
  FOREIGN KEY (usuario_id, curso_id) REFERENCES asignaciones(usuario_id, curso_id)
);
CREATE INDEX IF NOT EXISTS usuarios_rol ON usuarios(rol, activo);
CREATE INDEX IF NOT EXISTS asignaciones_curso ON asignaciones(curso_id);
CREATE INDEX IF NOT EXISTS visualizaciones_curso ON visualizaciones(curso_id);
CREATE INDEX IF NOT EXISTS notificaciones_usuario ON notificaciones(usuario_id, fecha);
