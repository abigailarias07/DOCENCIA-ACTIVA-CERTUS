import { solicitarAdmin, solicitud, imagenPrivada, datos, json } from "./api.js";
import { auth } from "./firebase-config.js";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

const API_URL_ADMIN = "/api/usuarios";

document.addEventListener("DOMContentLoaded", async () => {
  // =========================================================
  // 1. VERIFICAR SESIÓN ACTIVA DEL ADMINISTRADOR
  // =========================================================
  const perfil = await solicitarAdmin();
  if (!perfil) return;

  const usuarioSesion = perfil;

  // Referencias del DOM
  const txtNombre = document.getElementById("admin-nombre");
  const txtCorreo = document.getElementById("admin-correo");
  const txtDni = document.getElementById("admin-dni");
  const imgFoto = document.getElementById("admin-foto");
  const inputFotoAdmin = document.getElementById("input-foto-admin");
  const btnCambiarFoto = document.getElementById("btn-cambiar-foto");

  const modalClave = document.getElementById("modal-clave-admin");
  const btnEditarClave = document.getElementById("btn-editar-clave");
  const btnCerrarClave = document.getElementById("btn-cerrar-clave");
  const btnCerrarSesion = document.getElementById("btn-cerrar-sesion");
  const formCambiarClave = document.getElementById("form-cambiar-clave");
  const mensajeClave = document.getElementById("mensaje-clave");

  // =========================================================
  // 2. MOSTRAR DATOS DEL ADMINISTRADOR (API)
  // =========================================================
  txtNombre.textContent = usuarioSesion.nombre || "Administrador Certus";
  txtCorreo.textContent = usuarioSesion.correo || "";
  if (usuarioSesion.dni) {
    txtDni.textContent = `DNI: ${usuarioSesion.dni}`;
  }
  if (usuarioSesion.foto && imgFoto) {
    await imagenPrivada(imgFoto, usuarioSesion.foto);
  }

  const formPerfil = document.getElementById("form-perfil-admin");
  formPerfil.elements.nombre.value = usuarioSesion.nombre;
  formPerfil.elements.dni.value = usuarioSesion.dni;
  formPerfil.addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = formPerfil.querySelector("[role=status]");
    const nombre = formPerfil.elements.nombre.value.trim();
    const dni = formPerfil.elements.dni.value.trim();
    try {
      await datos("/api/me", json("PATCH", { nombre, dni }));
      txtNombre.textContent = nombre;
      txtDni.textContent = "DNI: " + (dni || "No registrado");
      status.textContent = "Perfil guardado.";
    } catch (error) { status.textContent = error.message; }
  });

  // =========================================================
  // 3. CAMBIAR FOTO DE PERFIL DESDE EL COMPUTADOR
  // =========================================================
  const abrirSelectorFoto = () => inputFotoAdmin && inputFotoAdmin.click();

  if (imgFoto) imgFoto.addEventListener("click", abrirSelectorFoto);
  if (btnCambiarFoto) btnCambiarFoto.addEventListener("click", abrirSelectorFoto);

  if (inputFotoAdmin) {
    inputFotoAdmin.addEventListener("change", async (e) => {
      const archivo = e.target.files[0];
      if (!archivo) return;

      if (!archivo.type.startsWith("image/")) {
        alert("Por favor selecciona un archivo de imagen válido (JPG, PNG, etc.).");
        return;
      }

      const formData = new FormData();
      formData.append("foto", archivo);

      try {
        const respuesta = await solicitud(`${API_URL_ADMIN}/${usuarioSesion.id}/foto`, {
          method: "PUT",
          body: formData
        });
        const datos = await respuesta.json();
        if (respuesta.ok && datos.exito && datos.fotoUrl) {
          await imagenPrivada(imgFoto, datos.fotoUrl);
        } else {
          alert(datos.mensaje || "No se pudo guardar la foto.");
        }
      } catch (error) {
        console.warn("No se pudo actualizar la fotografía.");
      }
    });
  }

  // =========================================================
  // 4. CONTROL DEL MODAL DE CONTRASEÑA
  // =========================================================
  btnEditarClave.addEventListener("click", () => {
    formCambiarClave.reset();
    mensajeClave.textContent = "";
    modalClave.showModal();
  });

  btnCerrarClave.addEventListener("click", () => {
    modalClave.close();
  });

  // =========================================================
  // 5. ACTUALIZAR CONTRASEÑA EN FIREBASE
  // =========================================================
  formCambiarClave.addEventListener("submit", (e) => {
    e.preventDefault();

    const claveActual = document.getElementById("clave-actual").value.trim();
    const claveNueva = document.getElementById("clave-nueva").value.trim();
    const claveConfirmar = document.getElementById("clave-confirmar").value.trim();

    if (claveNueva.length < 6) {
      mensajeClave.style.color = "#d9534f";
      mensajeClave.textContent = "La nueva contraseña debe tener al menos 6 caracteres.";
      return;
    }

    if (claveNueva !== claveConfirmar) {
      mensajeClave.style.color = "#d9534f";
      mensajeClave.textContent = "La nueva contraseña y su confirmación no coinciden.";
      return;
    }

    if (claveActual === claveNueva) {
      mensajeClave.style.color = "#d9534f";
      mensajeClave.textContent = "La nueva contraseña debe ser diferente a la actual.";
      return;
    }

    mensajeClave.style.color = "#555";
    mensajeClave.textContent = "Actualizando contraseña...";

    onAuthStateChanged(auth, async (userFirebase) => {
      if (!userFirebase) {
        mensajeClave.style.color = "#d9534f";
        mensajeClave.textContent = "Tu sesión de Firebase expiró. Cierra sesión y vuelve a entrar.";
        return;
      }

      try {
        // 1. Reautenticar y actualizar en Firebase Authentication
        const credencial = EmailAuthProvider.credential(userFirebase.email, claveActual);
        await reauthenticateWithCredential(userFirebase, credencial);
        await updatePassword(userFirebase, claveNueva);


        mensajeClave.style.color = "#28a745";
        mensajeClave.textContent = "¡Contraseña actualizada correctamente!";
        setTimeout(() => {
          modalClave.close();
          formCambiarClave.reset();
        }, 1200);
      } catch (error) {
        console.error("Error al cambiar contraseña:", error.code);
        mensajeClave.style.color = "#d9534f";
        if (error.code === "auth/wrong-password" || error.code === "auth/invalid-credential") {
          mensajeClave.textContent = "La contraseña actual no es correcta.";
        } else if (error.code === "auth/requires-recent-login") {
          mensajeClave.textContent = "Por seguridad, vuelve a iniciar sesión antes de cambiar tu clave.";
        } else {
          mensajeClave.textContent = "No se pudo actualizar la contraseña. Verifica tu conexión.";
        }
      }
    }, { onlyOnce: true });
  });

  // =========================================================
  // 6. CERRAR SESIÓN EN FIREBASE Y EN EL NAVEGADOR
  // =========================================================
  btnCerrarSesion.addEventListener("click", async () => {
    try {
      await signOut(auth);
    } catch (e) {
      console.warn("Error al cerrar sesión en Firebase:", e);
    }
    localStorage.removeItem("usuario_certus");
    sessionStorage.removeItem("usuario_certus");
    window.location.href = "login.html";
  });
});