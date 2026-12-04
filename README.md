# Docencia Activa CERTUS

El frontend estático se sirve en Firebase Hosting. Firebase Authentication gestiona las credenciales. La API Express valida cada token y consulta perfiles, roles y estado en libSQL. Turso conserva los datos en producción y YouTube sirve el video. Fotos y portadas se guardan como BLOB de hasta 256 KiB en Turso y solo se descargan con una sesión autorizada.

## Pruebas locales

Con Node.js 22 o posterior, ejecuta `npm --prefix backend ci` y `npm --prefix backend test`. La prueba usa una base libSQL temporal, simula Firebase Authentication y vuelve a abrir la base para comprobar persistencia.

Para probar en el navegador, ejecuta `node scripts/prepare-hosting.cjs` y después `firebase emulators:start --only hosting,auth --project docencia-activa-certus`. En la interfaz del emulador, normalmente http://127.0.0.1:4000/auth, crea una cuenta de prueba con un correo `@certus.edu.pe` y copia su UID. Crea `backend/.env` a partir de `backend/.env.example`, configura `BOOTSTRAP_ADMIN_UID` con ese UID y `CORS_ORIGIN=http://127.0.0.1:5000`. En otra terminal, desde `backend`, establece `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` y ejecuta `npm start`. Abre `http://127.0.0.1:5000`.

## Puesta en marcha gratuita

1. En [Turso](https://app.turso.tech/), elige Free y crea una base `docencia-activa-certus`. En los detalles de la base, copia la URL de conexión libSQL y crea un token de solo esa base con permiso de escritura. Con la CLI, las operaciones equivalentes son `turso db create docencia-activa-certus`, `turso db show docencia-activa-certus --url` y `turso db tokens create docencia-activa-certus`.
2. En [Firebase Authentication → Usuarios](https://console.firebase.google.com/project/docencia-activa-certus/authentication/users), abre o ubica la cuenta institucional que será administradora y copia su **UID de usuario**. Si todavía no existe, agrégala desde esa pantalla con una dirección que controles. El backend concede el rol inicial exclusivamente al UID configurado. Una vez que el administrador haya iniciado sesión, puedes quitar esa variable y el rol seguirá en Turso.
3. En Google Cloud IAM, crea una cuenta de servicio dedicada al backend en el proyecto existente y concédele **Administrador de Firebase Authentication** (`roles/firebaseauth.admin`). En **Cuentas de servicio → cuenta dedicada → Claves → Agregar clave → Crear clave nueva**, selecciona JSON. Usa esa clave solo en Railway. No guardes la descarga dentro del repositorio.
4. En [Railway](https://railway.com/), usa el plan Free y crea un proyecto vacío llamado `docencia-activa-certus`, con un servicio llamado `api`. Si conectas el repositorio desde la interfaz, usa `/backend` como **Root Directory** y `npm start` como **Start Command**. Para desplegar el código local con la CLI, vincula el servicio y ejecuta `railway up backend --path-as-root --service api` desde la raíz.
5. En el servicio **api → Variables**, agrega las siguientes variables. Aplica los cambios y genera un dominio en **Settings → Networking → Public Networking → Generate Domain**.

| Variable | Valor |
|---|---|
| `TURSO_DATABASE_URL` | URL libSQL de la base creada |
| `TURSO_AUTH_TOKEN` | Token privado de Turso |
| `FIREBASE_PROJECT_ID` | `docencia-activa-certus` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Contenido completo del JSON, pegado directamente como valor privado |
| `BOOTSTRAP_ADMIN_UID` | UID de la cuenta administrativa |
| `CORS_ORIGIN` | `https://docencia-activa-certus.web.app` |
| `PORT` | Deja que Railway lo proporcione |

6. Confirma que `https://<dominio-railway>/api/health` devuelve `{"exito":true}`. El servidor aplica el esquema inicial idempotente al arrancar. Configura la URL HTTPS de Railway en `productionApi` de `JS/api.js`. Registra ese cambio en Git. La preparación de Hosting empaqueta únicamente archivos web versionados.
7. Para validar antes de tocar la demo, publica un canal de vista previa de Firebase Hosting y autoriza **temporalmente** ese origen exacto en CORS y en los dominios de Authentication si hace falta. Valida ambos roles, recuperación, altas, archivos, curso, asignación, progreso, notificación y constancia. Confirma también un intento sin sesión y un intento de acceder a datos de otra persona. Cuando termine, retira el origen temporal y ejecuta `firebase deploy --only hosting --project docencia-activa-certus`.

## Respaldo y operación

Conserva respaldos privados obtenidos con la exportación de Turso fuera del repositorio. Antes de cambiar el esquema, exporta la base y comprueba que puedes importar el respaldo en una base separada. Conserva por separado un inventario de los UID de Firebase y de los accesos de servicio. Un respaldo de Turso no incluye credenciales de Firebase.

Si falla un alta, revisa ambos sistemas por el correo. El servidor crea primero la cuenta de Firebase deshabilitada y la habilita después de guardar el perfil. Si quedó registrada en Turso, usa el control de estado del panel. Si solo quedó en Firebase tras un fallo de red, verifica que es el alta fallida antes de corregirla manualmente.

Una asignación individual notifica al docente. El destinatario seleccionado en el formulario de creación asigna a los docentes activos correspondientes al crear el curso. El cambio posterior del destinatario conserva las asignaciones y el progreso ya registrados.

El reproductor registra la finalización cuando YouTube comunica que el video terminó. El servidor verifica que el docente tenga asignada la lección y que todas las lecciones tengan progreso antes de emitir la constancia. Esa señal permite seguimiento del curso, pero no acredita por sí sola que alguien haya visto cada segundo del video.
