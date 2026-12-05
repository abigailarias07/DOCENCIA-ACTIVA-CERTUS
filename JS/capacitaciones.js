import { solicitarAdmin, solicitud, imagenPrivada, datos, json } from "./api.js";
const API_URL_CURSOS = "/api/capacitaciones";

document.addEventListener("DOMContentLoaded", async () => {
  // =========================================================
  // 1. VERIFICAR SESIÓN ACTIVA
  // =========================================================
  const perfil = await solicitarAdmin();
  if (!perfil) return;

  const usuarioActual = perfil;
  const esAdmin = usuarioActual.rol === "administrador";

  // Referencias de vistas y botones de navegación
  const headerLista = document.getElementById("header-lista");
  const vistaLista = document.getElementById("vista-lista");
  const vistaCrear = document.getElementById("vista-crear");
  const btnIrACrear = document.getElementById("btn-ir-a-crear");
  const btnVolver = document.getElementById("btn-volver");
  const contenedorCursos = document.getElementById("contenedor-cursos");
  const inputBuscador = document.getElementById("buscador-curso");

  // Si no es administrador, ocultamos el botón de crear capacitaciones
  if (!esAdmin && btnIrACrear) {
    btnIrACrear.style.display = "none";
  }

  const formAsignar = document.getElementById("asignar-curso");
  const formAviso = document.getElementById("notificar-curso");
  const estadoGestion = document.getElementById("estado-gestion");
  const cursoEdicion = () => API_URL_CURSOS + "/" + document.getElementById("edit-id-curso").value;
  async function cargarGestion() {
    const { docentes } = await datos("/api/docentes");
    formAsignar.elements.docente.replaceChildren(new Option("Selecciona un docente", ""),
      ...docentes.filter(docente => docente.activo).map(docente => new Option(docente.nombre, docente.id)));
  }

  for (const [form, enviar] of [
    [formAsignar, () => datos(cursoEdicion() + "/asignaciones", json("POST", { usuarioId: formAsignar.elements.docente.value }))],
    [formAviso, async () => {
      await datos(cursoEdicion() + "/notificaciones", json("POST", { mensaje: formAviso.elements.mensaje.value }));
      formAviso.reset();
    }]
  ]) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const boton = form.querySelector("button");
      boton.disabled = true;
      try { await enviar(); estadoGestion.textContent = "Cambios guardados."; }
      catch (error) { estadoGestion.textContent = error.message; }
      finally { boton.disabled = false; }
    });
  }

  // Referencias de Creación
  const formNuevoCurso = document.getElementById("form-nuevo-curso");
  const inputPortada = document.getElementById("portada-curso");
  const labelPortada = document.getElementById("label-portada");

  // Referencias de Modal Editar y Visualizaciones
  const modalEditar = document.getElementById("modal-editar-curso");
  const btnCerrarEditar = document.getElementById("btn-cerrar-editar");
  const formEditarCurso = document.getElementById("form-editar-curso");
  const plantillaClase = document.getElementById("campos-clase");

  function agregarClase(form, clase) {
    const lista = form.querySelector("[data-clases]");
    const fila = plantillaClase.content.firstElementChild.cloneNode(true);
    fila.querySelector('[name="tituloClase"]').value = clase?.titulo ?? "";
    fila.querySelector('[name="videoClase"]').value = clase?.video_url ?? "";
    if (clase) fila.dataset.id = clase.id;
    const quitar = fila.querySelector("[data-quitar-clase]");
    if (clase) quitar.remove();
    else quitar.addEventListener("click", () => {
      if (lista.children.length > 1) fila.remove();
    });
    lista.append(fila);
  }

  function datosCurso(form) {
    const body = new FormData(form);
    body.delete("tituloClase");
    body.delete("videoClase");
    body.set("clases", JSON.stringify([...form.querySelector("[data-clases]").children].map(fila => ({
      id: fila.dataset.id,
      titulo: fila.querySelector('[name="tituloClase"]').value,
      video: fila.querySelector('[name="videoClase"]').value
    }))));
    return body;
  }

  for (const form of [formNuevoCurso, formEditarCurso]) {
    form.querySelector("[data-agregar-clase]").addEventListener("click", () => agregarClase(form));
  }
  agregarClase(formNuevoCurso);

  const tituloVisualizaciones = document.getElementById("titulo-visualizaciones");
  const listaDocentesVieron = document.getElementById("lista-docentes-vieron");

  // Referencias de Modal Reproductor YouTube
  const modalVideo = document.getElementById("modal-reproducir-video");
  const btnCerrarVideo = document.getElementById("btn-cerrar-video");
  const iframeYoutube = document.getElementById("iframe-youtube");
  const reproductorTitulo = document.getElementById("reproductor-titulo");
  const reproductorDescripcion = document.getElementById("reproductor-descripcion");

  let listaCursosGlobal = [];

  // =========================================================
  // 2. UTILIDAD: CONVERTIR CUALQUIER LINK DE YOUTUBE A EMBED
  // =========================================================
  function obtenerYoutubeEmbedUrl(url) {
    if (!url) return "";
    // Soporta youtube.com/watch?v=ID, youtu.be/ID, youtube.com/embed/ID
    const regex = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
    const match = url.match(regex);
    if (match && match[1]) {
      return `https://www.youtube.com/embed/${match[1]}?autoplay=1&rel=0`;
    }
    return url;
  }

  // =========================================================
  // 3. CAMBIO ENTRE VISTAS (LISTA <-> CREAR) Y MODALES
  // =========================================================
  btnIrACrear.addEventListener("click", () => {
    formNuevoCurso.reset();
    labelPortada.style.backgroundImage = "none";
    labelPortada.textContent = "+";
    headerLista.hidden = true;
    vistaLista.hidden = true;
    vistaCrear.hidden = false;
  });

  btnVolver.addEventListener("click", () => {
    vistaCrear.hidden = true;
    headerLista.hidden = false;
    vistaLista.hidden = false;
  });

  btnCerrarEditar.addEventListener("click", () => {
    modalEditar.close();
  });

  // Al cerrar el reproductor, vaciamos el src del iframe para detener el audio de YouTube
  btnCerrarVideo.addEventListener("click", () => {
    iframeYoutube.src = "";
    modalVideo.close();
  });

  // Vista previa de la imagen de portada al seleccionarla
  inputPortada.addEventListener("change", (e) => {
    const archivo = e.target.files[0];
    if (archivo) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        labelPortada.textContent = "";
        labelPortada.style.backgroundImage = `url(${ev.target.result})`;
        labelPortada.style.backgroundSize = "cover";
        labelPortada.style.backgroundPosition = "center";
      };
      reader.readAsDataURL(archivo);
    }
  });

  // =========================================================
  // 4. CARGAR CAPACITACIONES DESDE LA BASE DE DATOS (API REST - GET)
  // =========================================================
  async function cargarCapacitaciones() {
    try {
      const respuesta = await solicitud(API_URL_CURSOS);
      const datos = await respuesta.json();

      if (respuesta.ok && datos.exito) {
        let cursos = datos.capacitaciones;

        // Si el usuario NO es administrador, filtramos:
        // 1. Solo cursos con estado "abierto"
        // 2. Solo cursos dirigidos a "todos" o a su misma escuela/categoría
        if (!esAdmin) {
          cursos = cursos.filter(
            (curso) =>
              curso.estado === "abierto" &&
              (curso.destinatario === "todos" || curso.destinatario === usuarioActual.categoria)
          );
        }

        listaCursosGlobal = cursos;
        renderizarCursos(listaCursosGlobal);
      }
    } catch (error) {
      console.error("Error al cargar capacitaciones:", error);
    }
  }

  // =========================================================
  // 5. DIBUJAR TARJETAS DE CURSOS
  // =========================================================
  function renderizarCursos(cursos) {
    // Limpiamos tarjetas previas manteniendo el <h2>
    contenedorCursos.querySelectorAll("article.tarjeta-curso, p.sin-cursos").forEach((el) => el.remove());

    if (cursos.length === 0) {
      contenedorCursos.insertAdjacentHTML(
        "beforeend",
        `<p class="sin-cursos">No hay capacitaciones disponibles en este momento.</p>`
      );
      return;
    }

    cursos.forEach((curso) => {
      const articulo = document.createElement("article");
      articulo.className = "tarjeta-curso";

      // Etiqueta visual para el admin si el curso está cerrado
      const badgeEstado =
        esAdmin && curso.estado === "cerrado"
          ? `<span style="background: #d9534f; color: #fff; font-size: 0.75rem; padding: 2px 6px; border-radius: 4px; margin-left: 8px;">CERRADO</span>`
          : "";

      articulo.innerHTML = `
        <img src="../img/curso_excel.png" alt="Portada" width="100" style="cursor: pointer;">
        <div class="info-curso">
          <h3><span></span> ${badgeEstado}</h3>
          <p></p>
          <div style="display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px;">
            <button type="button" class="btn-ver-clase">VER CLASE</button>
            ${esAdmin ? `<button type="button" class="btn-editar-curso">EDITAR</button> <button type="button" class="btn-eliminar-curso">ELIMINAR</button>` : ""}
          </div>
        </div>
      `;

      articulo.querySelector("h3 span").textContent = curso.titulo;
      articulo.querySelector("p").textContent = curso.descripcion;
      imagenPrivada(articulo.querySelector("img"), curso.portada);
      // Evento para reproducir el video de YouTube en el sitio web
      const abrirReproductor = () => abrirModalVideo(curso);
      articulo.querySelector("img").addEventListener("click", abrirReproductor);
      articulo.querySelector(".btn-ver-clase").addEventListener("click", abrirReproductor);

      // Evento para abrir el modal de edición (solo admin)
      if (esAdmin) {
        articulo.querySelector(".btn-editar-curso").addEventListener("click", () => {
          abrirModalEditar(curso);
        });
        articulo.querySelector(".btn-eliminar-curso").addEventListener("click", async (event) => {
          if (!confirm(`¿Eliminar definitivamente la capacitación «${curso.titulo}»?`)) return;
          const boton = event.currentTarget;
          boton.disabled = true;
          try {
            await datos(API_URL_CURSOS + "/" + curso.id, { method: "DELETE" });
            await cargarCapacitaciones();
          } catch (error) {
            alert(error.message);
            if (error.status === 409) abrirModalEditar(curso);
          } finally {
            boton.disabled = false;
          }
        });
      }

      contenedorCursos.appendChild(articulo);
    });
  }

  // =========================================================
  // 6. REPRODUCIR VIDEO DE YOUTUBE Y REGISTRAR VISUALIZACIÓN
  // =========================================================
  async function abrirModalVideo(curso) {
    reproductorTitulo.textContent = curso.titulo;
    reproductorDescripcion.textContent = curso.descripcion;
    iframeYoutube.src = obtenerYoutubeEmbedUrl(curso.video_url);
    modalVideo.showModal();

    // Registramos que este usuario visualizó el curso
    try {
      await solicitud(`${API_URL_CURSOS}/${curso.id}/visualizar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          usuarioId: usuarioActual.id,
          nombre: usuarioActual.nombre,
          correo: usuarioActual.correo
        })
      });
    } catch (error) {
      console.warn("No se pudo registrar la visualización:", error);
    }
  }

  // =========================================================
  // 7. CREAR NUEVA CAPACITACIÓN (POST CON FORMDATA PARA PORTADA)
  // =========================================================
  formNuevoCurso.addEventListener("submit", async (e) => {
    e.preventDefault();

    const quiereNotificar = document.getElementById("notificar_docentes").checked;

    const formData = datosCurso(formNuevoCurso);
    formData.append("enviarNotificacion", quiereNotificar ? "1" : "0");

    const btnSubmit = formNuevoCurso.querySelector('button[type="submit"]');
    btnSubmit.disabled = true;
    btnSubmit.textContent = "SUBIENDO...";

    try {
      const respuesta = await solicitud(API_URL_CURSOS, {
        method: "POST",
        body: formData // Enviamos FormData para soportar la imagen de portada
      });

      const datos = await respuesta.json();

      if (respuesta.ok && datos.exito) {
        alert("Capacitación subida correctamente.");
        formNuevoCurso.reset();
        formNuevoCurso.querySelector("[data-clases]").replaceChildren();
        agregarClase(formNuevoCurso);
        vistaCrear.hidden = true;
        headerLista.hidden = false;
        vistaLista.hidden = false;
        cargarCapacitaciones();
      } else {
        alert(datos.mensaje || "Error al subir la capacitación.");
      }
    } catch (error) {
      console.error("Error al crear capacitación:", error);
      alert("Error de conexión con el servidor.");
    } finally {
      btnSubmit.disabled = false;
      btnSubmit.textContent = "SUBIR CAPACITACIÓN";
    }
  });

  // =========================================================
  // 8. MODAL EDITAR CAPACITACIÓN Y VER VISUALIZACIONES
  // =========================================================
  async function abrirModalEditar(curso) {
    document.getElementById("edit-id-curso").value = curso.id;
    document.getElementById("edit-estado").value = curso.estado;
    document.getElementById("edit-destinatario").value = curso.destinatario;
    document.getElementById("edit-titulo").value = curso.titulo;
    document.getElementById("edit-descripcion").value = curso.descripcion;
    const editor = formEditarCurso.querySelector("[data-clases]");
    const guardar = formEditarCurso.querySelector('[type="submit"]');
    const agregar = formEditarCurso.querySelector("[data-agregar-clase]");
    editor.replaceChildren();
    guardar.disabled = agregar.disabled = true;

    // Limpiamos y consultamos la lista de docentes que visualizaron este curso
    tituloVisualizaciones.textContent = "DOCENTES QUE VISUALIZARON (Cargando...)";
    listaDocentesVieron.innerHTML = "";
    modalEditar.showModal();
    estadoGestion.textContent = "";
    cargarGestion().catch(error => { estadoGestion.textContent = error.message; });
    try {
      const { clases } = await datos(API_URL_CURSOS + "/" + curso.id);
      if (cursoEdicion() !== API_URL_CURSOS + "/" + curso.id) return;
      for (const clase of clases) agregarClase(formEditarCurso, clase);
      if (!clases.length) agregarClase(formEditarCurso);
      guardar.disabled = agregar.disabled = false;
    } catch (error) {
      estadoGestion.textContent = error.message;
    }

    try {
      const respuesta = await solicitud(`${API_URL_CURSOS}/${curso.id}/visualizaciones`);
      const datos = await respuesta.json();

      if (respuesta.ok && datos.exito) {
        const espectadores = datos.visualizaciones || [];
        tituloVisualizaciones.textContent = `DOCENTES QUE VISUALIZARON (${espectadores.length})`;

        if (espectadores.length === 0) {
          listaDocentesVieron.innerHTML = "<li>Ningún docente ha visto esta capacitación aún.</li>";
        } else {
          espectadores.forEach((doc) => {
            const li = document.createElement("li");
            li.style.padding = "4px 0";
            li.textContent = `• ${doc.nombre} (${doc.correo})`;
            listaDocentesVieron.appendChild(li);
          });
        }
      }
    } catch (error) {
      tituloVisualizaciones.textContent = "DOCENTES QUE VISUALIZARON (0)";
    }
  }

  // Guardar cambios al editar capacitación (PUT)
  formEditarCurso.addEventListener("submit", async (e) => {
    e.preventDefault();
    const cursoId = document.getElementById("edit-id-curso").value;
    const guardar = formEditarCurso.querySelector('[type="submit"]');
    const formData = datosCurso(formEditarCurso);
    guardar.disabled = true;

    try {
      const respuesta = await solicitud(`${API_URL_CURSOS}/${cursoId}`, {
        method: "PUT",
        body: formData
      });

      const datos = await respuesta.json();

      if (respuesta.ok && datos.exito) {
        alert("Capacitación actualizada con éxito.");
        modalEditar.close();
        cargarCapacitaciones();
      } else {
        alert(datos.mensaje || "No se pudo actualizar la capacitación.");
      }
    } catch (error) {
      console.error("Error al actualizar curso:", error);
      alert("Error de conexión con el servidor.");
    } finally {
      guardar.disabled = false;
    }
  });

  // =========================================================
  // 9. BUSCADOR DE CURSOS EN TIEMPO REAL
  // =========================================================
  if (inputBuscador) {
    inputBuscador.addEventListener("input", (e) => {
      const texto = e.target.value.toLowerCase().trim();
      const filtrados = listaCursosGlobal.filter(
        (c) =>
          c.titulo.toLowerCase().includes(texto) ||
          c.descripcion.toLowerCase().includes(texto)
      );
      renderizarCursos(filtrados);
    });
  }

  // Carga inicial
  cargarCapacitaciones();
});