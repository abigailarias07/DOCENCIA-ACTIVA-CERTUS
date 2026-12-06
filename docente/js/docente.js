import { datos, exigirRol, imagenPrivada, solicitud } from "../../JS/api.js";
import { auth } from "../../JS/firebase-config.js";
import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const guardar = (clave, valor, sesion = false) => {
  try { (sesion ? sessionStorage : localStorage).setItem(clave, valor); } catch { /* Almacenamiento bloqueado. */ }
};
const leer = (clave, sesion = false) => {
  try { return (sesion ? sessionStorage : localStorage).getItem(clave); } catch { return null; }
};
const quitar = (clave, sesion = false) => {
  try { (sesion ? sessionStorage : localStorage).removeItem(clave); } catch { /* Almacenamiento bloqueado. */ }
};
const avisar = (selector, mensaje, color = "") => {
  const elemento = $(selector);
  if (elemento) {
    if (color) elemento.style.color = color;
    elemento.textContent = mensaje;
  }
};
const correoValido = (correo) => /^[^\s@]+@certus\.edu\.pe$/i.test(correo);
const paginaActual = () => location.pathname.split("/").pop();

function actualizarAvance(barra, porcentaje, avance) {
  const progreso = $(barra);
  progreso.style.width = `${avance}%`;
  progreso.parentElement.setAttribute("aria-valuenow", String(avance));
  progreso.closest(".barra").classList.toggle("completa", avance === 100);
  $(porcentaje).textContent = `${avance}%`;
}

// 2.1. BÚSQUEDA DE CAPACITACIONES
function buscarCapacitaciones() {
  const formulario = $("#buscador-capacitaciones");
  const campo = $("#buscar-curso");
  const contenedor = $("#lista-capacitaciones");
  const mensaje = $("#sin-resultados-cursos");
  if (!formulario || !campo || !contenedor || !mensaje) return;

  const filtrar = () => {
    const consulta = campo.value.trim().toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    let visibles = 0;
    contenedor.querySelectorAll(".tarjeta-curso").forEach((tarjeta) => {
      const nombre = (tarjeta.querySelector("h2")?.textContent || "")
        .toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const coincide = nombre.includes(consulta);
      tarjeta.hidden = !coincide;
      if (coincide) visibles++;
    });
    mensaje.hidden = visibles !== 0;
  };

  campo.addEventListener("input", filtrar);
  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    filtrar();
    campo.focus();
  });
}

// 3. INICIO DE SESIÓN, RECUPERACIÓN Y CAMBIO DE CONTRASEÑA (FIREBASE)
function mostrarContrasena() {
  $$('[data-mostrar-clave]').forEach((boton) => boton.addEventListener("click", () => {
    const campo = document.getElementById(boton.dataset.mostrarClave);
    if (!campo) return;
    const visible = campo.type === "password";
    campo.type = visible ? "text" : "password";
    boton.textContent = visible ? "Ocultar" : "Mostrar";
    boton.setAttribute("aria-label", `${visible ? "Ocultar" : "Mostrar"} contraseña`);
  }));
}

function iniciarSesion() {
  const formulario = $("#form-login");
  if (!formulario) return;
  const correo = $("#correo"), clave = $("#clave"), recordar = $("#recordar");
  const anterior = leer("correo_docente_certus");
  if (anterior) { correo.value = anterior; recordar.checked = true; }

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const valor = correo.value.trim().toLowerCase();

    if (!correoValido(valor)) {
      avisar("#mensaje-login", "Ingresa un correo institucional @certus.edu.pe.", "#d9534f");
      correo.focus();
      return;
    }
    if (!clave.value) {
      avisar("#mensaje-login", "Ingresa tu contraseña.", "#d9534f");
      clave.focus();
      return;
    }

    avisar("#mensaje-login", "Verificando credenciales...", "#555");

    try {
      await signInWithEmailAndPassword(auth, valor, clave.value);
      try { await exigirRol("docente"); }
      catch (error) {
        await signOut(auth);
        avisar("#mensaje-login", error.message, "#d9534f");
        return;
      }
      recordar.checked ? guardar("correo_docente_certus", valor) : quitar("correo_docente_certus");
      location.assign("mis_capacitaciones.html");
    } catch (error) {
      console.error("Error login docente:", error.code);
      if (
        error.code === "auth/invalid-credential" ||
        error.code === "auth/user-not-found" ||
        error.code === "auth/wrong-password"
      ) {
        avisar("#mensaje-login", "Correo o contraseña incorrectos.", "#d9534f");
      } else if (error.code === "auth/too-many-requests") {
        avisar("#mensaje-login", "Demasiados intentos fallidos. Espera unos minutos.", "#d9534f");
      } else {
        avisar("#mensaje-login", "No se pudo iniciar sesión. Revisa tu conexión.", "#d9534f");
      }
    }
  });
}

function recuperarContrasena() {
  const formRecuperar = $("#form-recuperar");
  if (!formRecuperar) return;

  const pasos = $$("[data-paso]");
  const cambiarPaso = (numero) => {
    pasos.forEach((paso) => { paso.hidden = Number(paso.dataset.paso) !== numero; });
    pasos.find((paso) => Number(paso.dataset.paso) === numero)?.querySelector("h1")?.focus();
  };

  formRecuperar.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const correo = $("#correo-recuperar").value.trim().toLowerCase();

    if (!correoValido(correo)) {
      avisar("#mensaje-recuperar", "Ingresa un correo @certus.edu.pe válido.", "#d9534f");
      return;
    }

    avisar("#mensaje-recuperar", "Enviando enlace de recuperación...", "#555");

    try {
      await sendPasswordResetEmail(auth, correo);
      cambiarPaso(2);
    } catch (error) {
      console.error("Error al enviar correo de recuperación:", error.code);
      if (error.code === "auth/user-not-found") {
        avisar("#mensaje-recuperar", "No existe una cuenta registrada con ese correo institucional.", "#d9534f");
      } else {
        avisar("#mensaje-recuperar", "No se pudo enviar el enlace. Inténtalo nuevamente.", "#d9534f");
      }
    }
  });
}

// 4. DETALLE DE CURSO Y REPRODUCTOR
function perfil(datosSesion) {
  if ($("#correo-perfil")) {
    $("#correo-perfil").textContent = datosSesion?.correo || "No hay una sesión iniciada";
  }
  if ($("#nombre-perfil")) {
    $("#nombre-perfil").textContent = datosSesion?.nombre || "Docente Certus";
  }

  const iconoHeader = $('.accion-icono[href="perfil.html"]');
  if (datosSesion?.foto && iconoHeader) {
    const imgHeader = elemento("img");
    imgHeader.alt = "Mi perfil";
    iconoHeader.replaceChildren(imgHeader);
    imagenPrivada(imgHeader, datosSesion.foto);
  }

  const imgFoto = $("#foto-perfil-docente");
  const inputFoto = $("#input-foto-docente");
  const btnFoto = $("#btn-cambiar-foto-docente");

  if (datosSesion?.foto && imgFoto) {
    imagenPrivada(imgFoto, datosSesion.foto);
  }

  if (imgFoto && inputFoto && btnFoto && datosSesion?.id) {
    const abrirSelector = () => inputFoto.click();
    imgFoto.addEventListener("click", abrirSelector);
    btnFoto.addEventListener("click", abrirSelector);

    inputFoto.addEventListener("change", async (e) => {
      const archivo = e.target.files[0];
      if (!archivo) return;

      if (!archivo.type.startsWith("image/")) {
        avisar("#mensaje-foto-docente", "Selecciona una imagen válida (JPG, PNG).", "#d9534f");
        return;
      }

      avisar("#mensaje-foto-docente", "Subiendo foto...", "#555");
      const formData = new FormData();
      formData.append("foto", archivo);

      try {
        const respuesta = await solicitud(`/api/usuarios/${datosSesion.id}/foto`, {
          method: "PUT",
          body: formData
        });
        const resultado = await respuesta.json();
        if (respuesta.ok && resultado.fotoUrl) {
          await imagenPrivada(imgFoto, resultado.fotoUrl);
          if (iconoHeader) {
            const imgHeader = iconoHeader.querySelector("img") || elemento("img");
            imgHeader.alt = "Mi perfil";
            iconoHeader.replaceChildren(imgHeader);
            await imagenPrivada(imgHeader, resultado.fotoUrl);
          }
          avisar("#mensaje-foto-docente", "Foto actualizada.", "#167d48");
        } else {
          avisar("#mensaje-foto-docente", resultado.mensaje || "No se pudo guardar la foto.", "#d9534f");
        }
      } catch {
        avisar("#mensaje-foto-docente", "Error de conexión al subir la foto.", "#d9534f");
      }
    });
  }

  // Modal de cambio de contraseña dentro del perfil del docente
  const modalClave = $("#modal-clave-docente");
  const btnAbrirClave = $("#btn-abrir-clave-docente");
  const btnCerrarClave = $("#btn-cerrar-clave-docente");
  const formCambiarClave = $("#form-cambiar-clave-docente");

  if (modalClave && btnAbrirClave && formCambiarClave) {
    btnAbrirClave.addEventListener("click", () => {
      formCambiarClave.reset();
      avisar("#mensaje-clave-docente", "");
      modalClave.showModal();
    });

    btnCerrarClave?.addEventListener("click", () => modalClave.close());

    formCambiarClave.addEventListener("submit", (evento) => {
      evento.preventDefault();
      const claveActual = $("#clave-actual-docente").value.trim();
      const claveNueva = $("#clave-nueva-docente").value.trim();
      const claveConfirmar = $("#clave-confirmar-docente").value.trim();

      if (claveNueva.length < 6) {
        avisar("#mensaje-clave-docente", "La nueva contraseña debe tener al menos 6 caracteres.", "#d9534f");
        return;
      }
      if (claveNueva !== claveConfirmar) {
        avisar("#mensaje-clave-docente", "Las contraseñas nuevas no coinciden.", "#d9534f");
        return;
      }
      if (claveActual === claveNueva) {
        avisar("#mensaje-clave-docente", "La nueva contraseña debe ser diferente a la actual.", "#d9534f");
        return;
      }

      avisar("#mensaje-clave-docente", "Actualizando contraseña...", "#555");

      onAuthStateChanged(auth, async (userFirebase) => {
        if (!userFirebase) {
          avisar("#mensaje-clave-docente", "Tu sesión expiró. Cierra sesión y vuelve a ingresar.", "#d9534f");
          return;
        }

        try {
          const credencial = EmailAuthProvider.credential(userFirebase.email, claveActual);
          await reauthenticateWithCredential(userFirebase, credencial);
          await updatePassword(userFirebase, claveNueva);

          avisar("#mensaje-clave-docente", "¡Contraseña actualizada correctamente!", "#28a745");
          setTimeout(() => {
            modalClave.close();
            formCambiarClave.reset();
          }, 1200);
        } catch (error) {
          console.error("Error al actualizar clave del docente:", error.code);
          if (error.code === "auth/wrong-password" || error.code === "auth/invalid-credential") {
            avisar("#mensaje-clave-docente", "La contraseña actual es incorrecta.", "#d9534f");
          } else if (error.code === "auth/requires-recent-login") {
            avisar("#mensaje-clave-docente", "Por seguridad, vuelve a iniciar sesión antes de cambiar tu contraseña.", "#d9534f");
          } else {
            avisar("#mensaje-clave-docente", "No se pudo cambiar la contraseña. Inténtalo de nuevo.", "#d9534f");
          }
        }
      }, { onlyOnce: true });
    });
  }

  $("#cerrar-sesion")?.addEventListener("click", async (evento) => {
    evento.preventDefault();
    try {
      await signOut(auth);
    } catch (e) {
      console.warn("Error al cerrar sesión en Firebase:", e);
    }
    location.assign("login.html");
  });
}

// 6. NAVEGACIÓN Y CONSTANCIAS
function prepararNavegacion() {
  $$(".navegacion a").forEach((enlace) => {
    if (enlace.getAttribute("href") === paginaActual()) enlace.setAttribute("aria-current", "page");
  });
  $("#imprimir-constancia")?.addEventListener("click", () => window.print());
}

function elemento(tag, texto, clase) {
  const node = document.createElement(tag);
  if (texto) node.textContent = texto;
  if (clase) node.className = clase;
  return node;
}

function enlace(texto, href) {
  const node = elemento("a", texto, "boton");
  node.href = href;
  return node;
}

const detalle = id => "detalle_curso.html?curso=" + id;
const constancia = id => "curso_completado.html?curso=" + id;
const leccion = (id, clase) => "reproductor_pendiente.html?curso=" + id + "&clase=" + clase;

async function listaCursos() {
  const lista = $("#lista-capacitaciones");
  const tabla = $(".tabla tbody");
  if (!lista && !tabla) return;
  const { capacitaciones } = await datos("/api/capacitaciones");
  if (tabla) {
    const completados = capacitaciones.filter(curso => curso.progreso === 100);
    if (!completados.length) {
      const fila = elemento("tr");
      const celda = elemento("td", "Aún no tienes constancias disponibles. Completa una capacitación al 100%.");
      celda.colSpan = 3;
      fila.append(celda);
      tabla.replaceChildren(fila);
      return;
    }
    tabla.replaceChildren(...completados.map(curso => {
      const fila = elemento("tr");
      const celda = elemento("td");
      celda.append(enlace("Ver constancia", constancia(curso.id)));
      fila.append(elemento("td", curso.titulo), elemento("td", "Completado"), celda);
      return fila;
    }));
    return;
  }
  lista.replaceChildren(...capacitaciones.map(curso => {
    const tarjeta = elemento("article", "", "tarjeta-curso");
    const portada = elemento("div", curso.portada ? "" : curso.titulo[0], curso.portada ? "imagen-curso" : "imagen-curso excel");
    if (curso.portada) {
      const img = elemento("img");
      img.src = "../img/curso_excel.png";
      img.alt = "";
      portada.append(img);
      imagenPrivada(img, curso.portada);
    }
    tarjeta.append(portada, elemento("h2", curso.titulo),
      elemento("p", "Progreso: " + curso.progreso + "%"), enlace("Ver capacitación", detalle(curso.id)));
    if (curso.progreso === 100) tarjeta.append(enlace("Ver constancia", constancia(curso.id)));
    return tarjeta;
  }));
  if (!capacitaciones.length) lista.append(elemento("p", "Todavía no tienes capacitaciones asignadas."));
  buscarCapacitaciones();
}

async function cursoActual(datosSesion) {
  const pagina = paginaActual();
  const esDetalle = Boolean($("#detalle-curso"));
  const esClase = Boolean($("#contenido-clase"));
  const esConstancia = pagina === "curso_completado.html";
  if (!esDetalle && !esClase && !esConstancia) return;
  const params = new URLSearchParams(location.search);
  const id = params.get("curso");

  if (esConstancia) {
    let cursoId = id;
    if (!/^\d+$/.test(cursoId ?? "")) {
      const { capacitaciones } = await datos("/api/capacitaciones");
      const completado = capacitaciones.find(c => c.progreso === 100);
      if (!completado) throw new Error("Aún no tienes cursos completados al 100% para generar una constancia.");
      cursoId = String(completado.id);
    }
    const { constancia: emitida } = await datos("/api/capacitaciones/" + cursoId + "/constancia", { method: "POST" });
    $("#constancia .nombre").textContent = emitida.nombre || datosSesion?.nombre || "Docente CERTUS";
    $("#constancia .curso").textContent = emitida.titulo || "Capacitación CERTUS";
    $(".descripcion.centrado").textContent = `${emitida.titulo} · Progreso: 100%`;
    $("#constancia .aviso-constancia").textContent = `Código de verificación: ${emitida.codigo}`;
    document.title = `Constancia - ${emitida.titulo} | CERTUS`;
    $("#constancia").hidden = $("#imprimir-constancia").hidden = false;
    return;
  }

  if (!/^\d+$/.test(id ?? "")) throw new Error("Selecciona una capacitación.");
  const endpoint = "/api/capacitaciones/" + id;
  const { curso, clases } = await datos(endpoint);
  const avance = () => clases.length ? Math.floor(100 * clases.filter(clase => clase.completada).length / clases.length) : 0;
  if (esDetalle) {
    $("#titulo-curso").textContent = curso.titulo;
    $("#descripcion-clase").textContent = curso.descripcion;
    $("#nombre-clase").textContent = clases[0]?.titulo || "Sin clases";
    $("#portada-clase").textContent = $("#portada-curso").textContent = curso.titulo[0];
    actualizarAvance("#barra-curso", "#porcentaje-curso", avance());
    $("#lista-lecciones").replaceChildren(...clases.map(clase => {
      const item = elemento("li");
      const claseLink = enlace(clase.titulo, leccion(id, clase.id));
      claseLink.classList.remove("boton");
      claseLink.append(elemento("small", clase.completada ? "Completada" : "Pendiente"));
      item.append(claseLink);
      return item;
    }));
    $("#ver-clase").hidden = !clases.length;
    if (clases.length) $("#ver-clase").href = leccion(id, (clases.find(clase => !clase.completada) ?? clases[0]).id);
    return;
  }
  const pos = clases.findIndex(clase => String(clase.id) === params.get("clase"));
  if (pos < 0) throw new Error("Clase no disponible.");
  const clase = clases[pos];
  $("#titulo-clase").textContent = clase.titulo;
  $("#curso-clase").textContent = curso.titulo;
  $("#volver-detalle").href = detalle(id);
  for (const [selector, otra] of [["#clase-anterior", clases[pos - 1]], ["#clase-siguiente", clases[pos + 1]]]) {
    $(selector).hidden = !otra;
    if (otra) $(selector).href = leccion(id, otra.id);
  }
  const actualizar = () => {
    actualizarAvance("#progreso-clase", "#porcentaje-clase", avance());
    $("#ir-constancia").href = constancia(id);
    $("#ir-constancia").hidden = avance() !== 100;
  };
  actualizar();
  const video = new URL(clase.video_url).searchParams.get("v");
  const frame = elemento("iframe");
  frame.title = clase.titulo;
  frame.width = "100%";
  frame.height = "100%";
  frame.allowFullscreen = true;
  frame.src = "https://www.youtube.com/embed/" + encodeURIComponent(video) + "?enablejsapi=1&origin=" + encodeURIComponent(location.origin);
  $(".pantalla-video").replaceChildren(frame);
  const estado = elemento("p", "", "nota");
  $(".pantalla-video").after(estado);
  window.onYouTubeIframeAPIReady = () => {
    new window.YT.Player(frame, { events: {
      async onStateChange(event) {
        try {
          if (event.data === window.YT.PlayerState.PLAYING) await datos(endpoint + "/visualizar", { method: "POST" });
          if (event.data === window.YT.PlayerState.ENDED) {
            await datos(endpoint + "/clases/" + clase.id + "/progreso", { method: "PUT" });
            clase.completada = true;
            actualizar();
          }
        } catch (error) { estado.textContent = error.message; }
      },
      onError() { estado.textContent = "El video de YouTube no está disponible."; }
    } });
  };
  const script = elemento("script");
  script.src = "https://www.youtube.com/iframe_api";
  script.onerror = () => { estado.textContent = "No se pudo conectar con YouTube."; };
  document.head.append(script);
}

async function notificaciones() {
  const lista = $("#lista-avisos");
  const contador = $("#contador-avisos");
  if (!lista && !contador) return;
  const { notificaciones: avisos } = await datos("/api/notificaciones");
  const contar = () => { if (contador) contador.textContent = avisos.filter(aviso => !aviso.leida).length; };
  contar();
  if (!lista) return;
  lista.replaceChildren(...avisos.map(aviso => {
    const item = elemento("li", "", aviso.leida ? "" : "no-leido");
    const boton = elemento("button", aviso.leida ? "Leída" : "Marcar como leída", "boton suave");
    boton.disabled = Boolean(aviso.leida);
    boton.addEventListener("click", async () => {
      try {
        await datos("/api/notificaciones/" + aviso.id, { method: "PATCH" });
        aviso.leida = true;
        item.classList.remove("no-leido");
        boton.textContent = "Leída";
        boton.disabled = true;
        contar();
      } catch (error) { alert(error.message); }
    });
    item.append(elemento("p", aviso.mensaje), boton);
    return item;
  }));
  if (!avisos.length) lista.append(elemento("li", "No tienes notificaciones."));
}

async function cargarPortal() {
  try {
    const datosSesion = await exigirRol("docente");
    perfil(datosSesion);
    await Promise.all([listaCursos(), cursoActual(datosSesion), notificaciones()]);
  } catch (error) {
    if (!auth.currentUser || [401, 403].includes(error.status)) location.replace("login.html");
    else $("main")?.replaceChildren(elemento("p", error.message, "descripcion"));
  }
}

prepararNavegacion();
mostrarContrasena();
iniciarSesion();
recuperarContrasena();
if (!["login.html", "recuperar_contrasena.html"].includes(paginaActual())) cargarPortal();