import { ref, computed } from "vue";

// Estado del chat, compartido por toda la app. Las conversaciones se guardan en la
// base de datos del servidor; aquí solo está la que se está viendo.
// Cada mensaje: { id, role, content, foto?, tieneFoto?, error?, detenido?, excluir? }

// ---- Identificador de este navegador ----
// No hay cuentas: cada navegador tiene un código al azar y el servidor guarda
// las conversaciones a nombre de ese código.
function obtenerClienteId() {
  const nuevo = () =>
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    let id = localStorage.getItem("compadre-cliente");
    if (!id) {
      id = nuevo();
      localStorage.setItem("compadre-cliente", id);
    }
    return id;
  } catch {
    return nuevo(); // sin almacenamiento: solo dura mientras la página esté abierta
  }
}
export const clienteId = obtenerClienteId();

// Antes la conversación se guardaba en el navegador; ahora va a la base de datos.
try {
  localStorage.removeItem("compadre-chat-v1");
} catch {
  // nada que limpiar
}

function recordarUltima(id) {
  try {
    if (id) localStorage.setItem("compadre-ultima", id);
    else localStorage.removeItem("compadre-ultima");
  } catch {
    // no pasa nada si no se puede recordar
  }
}
function ultimaRecordada() {
  try {
    return localStorage.getItem("compadre-ultima");
  } catch {
    return null;
  }
}

async function api(ruta, opciones = {}) {
  const res = await fetch(ruta, {
    ...opciones,
    headers: { "Content-Type": "application/json", "X-Cliente-Id": clienteId, ...opciones.headers },
  });
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try {
      msg = (await res.json()).error ?? msg;
    } catch {
      // no era JSON
    }
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return res;
}

export function urlFoto(mensajeId) {
  return `/api/fotos/${mensajeId}?c=${encodeURIComponent(clienteId)}`;
}

// ---- Estado ----
let idLocal = 1;
const conversaciones = ref([]); // [{ id, titulo, actualizada, cantidad }]
const conversacionId = ref(null);
const mensajes = ref([]);
const cargando = ref(false);
const abriendo = ref(false);
const errorLista = ref("");
let controlador = null;

const tituloActual = computed(
  () => conversaciones.value.find((c) => c.id === conversacionId.value)?.titulo ?? "",
);

async function cargarLista() {
  try {
    conversaciones.value = await (await api("/api/conversaciones")).json();
    errorLista.value = "";
  } catch (e) {
    errorLista.value =
      e instanceof TypeError ? "No hay conexión con el servidor." : e.message;
  }
}

async function abrir(id) {
  if (cargando.value) detener();
  if (id === conversacionId.value && mensajes.value.length) return;
  abriendo.value = true;
  try {
    const datos = await (await api(`/api/conversaciones/${encodeURIComponent(id)}`)).json();
    conversacionId.value = datos.id;
    mensajes.value = datos.mensajes.map((m) => ({
      ...m,
      foto: m.tieneFoto ? urlFoto(m.id) : undefined,
    }));
    recordarUltima(datos.id);
  } catch (e) {
    if (e.status === 404) {
      // La conversación ya no existe: empezamos una nueva.
      nueva();
      cargarLista();
    } else {
      throw e;
    }
  } finally {
    abriendo.value = false;
  }
}

// Cuando se abre la app, retomamos la última conversación que se estaba viendo.
const listo = (async () => {
  await cargarLista();
  const ultima = ultimaRecordada();
  if (ultima && conversaciones.value.some((c) => c.id === ultima)) {
    try {
      await abrir(ultima);
    } catch {
      // si falla, simplemente empieza vacía
    }
  }
})();

async function pedir(cuerpo) {
  const usuario = mensajes.value[mensajes.value.length - 2];
  const respuesta = mensajes.value[mensajes.value.length - 1];
  cargando.value = true;
  controlador = new AbortController();

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Cliente-Id": clienteId },
      body: JSON.stringify({ ...cuerpo, conversacionId: conversacionId.value }),
      signal: controlador.signal,
    });

    // El servidor dice en qué conversación quedó guardado (aunque haya error).
    const idConv = res.headers.get("X-Conversacion-Id");
    if (idConv && idConv !== conversacionId.value) {
      conversacionId.value = idConv;
      recordarUltima(idConv);
      cargarLista();
    }

    // Fichas de raza que el servidor le dio a la IA para esta respuesta.
    try {
      const fichas = JSON.parse(decodeURIComponent(res.headers.get("X-Fichas") || "%5B%5D"));
      if (Array.isArray(fichas)) respuesta.fichas = fichas;
    } catch {
      // sin fichas
    }
    // Fragmentos de la biblioteca que recibió la IA (se muestran solo los que cite).
    try {
      const fuentes = JSON.parse(decodeURIComponent(res.headers.get("X-Fuentes") || "%5B%5D"));
      if (Array.isArray(fuentes)) respuesta.fuentes = fuentes;
    } catch {
      // sin fuentes
    }

    if (!res.ok) {
      const texto = await res.text();
      let msg = texto;
      try {
        msg = JSON.parse(texto).error ?? texto;
      } catch {
        // no era JSON
      }
      if (res.status === 413) msg = "La foto es demasiado grande. Prueba con otra.";
      if (res.status === 404) {
        conversacionId.value = null;
        recordarUltima(null);
      }
      throw new Error(msg || `Error ${res.status}`);
    }

    const lector = res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { value, done } = await lector.read();
      if (done) break;
      respuesta.content += decoder.decode(value, { stream: true });
    }
    if (!respuesta.content.trim()) {
      throw new Error("No llegó ninguna respuesta. Intenta de nuevo.");
    }
  } catch (err) {
    if (err.name === "AbortError") {
      respuesta.detenido = true;
      if (!respuesta.content.trim()) {
        usuario.excluir = true;
        respuesta.excluir = true;
      }
    } else {
      respuesta.content =
        err instanceof TypeError
          ? "No hay conexión con el servidor. Revisa que la app siga abierta (npm start)."
          : err.message || "Ocurrió un error.";
      respuesta.error = true;
      usuario.excluir = true;
    }
  } finally {
    cargando.value = false;
    controlador = null;
    cargarLista(); // actualiza el orden y la fecha en el historial
  }
}

async function enviar({ texto = "", imagen = null } = {}) {
  texto = texto.trim();
  if ((!texto && !imagen) || cargando.value) return;

  mensajes.value.push({
    id: `l${idLocal++}`,
    role: "user",
    content: texto,
    tieneFoto: !!imagen,
    foto: imagen?.dataUrl,
  });
  mensajes.value.push({ id: `l${idLocal++}`, role: "assistant", content: "" });
  await pedir({
    pregunta: texto,
    imagen: imagen ? { mimeType: imagen.mimeType, data: imagen.data } : undefined,
  });
}

// Vuelve a pedir la última respuesta (por ejemplo, después de un error).
async function regenerar() {
  if (cargando.value || !conversacionId.value) return;
  const i = mensajes.value.findLastIndex((m) => m.role === "user");
  if (i < 0) return;

  mensajes.value[i].excluir = false;
  mensajes.value.splice(i + 1);
  mensajes.value.push({ id: `l${idLocal++}`, role: "assistant", content: "" });
  await pedir({ regenerar: true });
}

function detener() {
  controlador?.abort();
}

function nueva() {
  detener();
  conversacionId.value = null;
  mensajes.value = [];
  recordarUltima(null);
}

async function borrar(id) {
  await api(`/api/conversaciones/${encodeURIComponent(id)}`, { method: "DELETE" });
  conversaciones.value = conversaciones.value.filter((c) => c.id !== id);
  if (id === conversacionId.value) nueva();
}

async function renombrar(id, titulo) {
  titulo = titulo.trim();
  if (!titulo) return;
  await api(`/api/conversaciones/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ titulo }),
  });
  const c = conversaciones.value.find((c) => c.id === id);
  if (c) c.titulo = titulo.slice(0, 80);
}

export function useChat() {
  return {
    conversaciones,
    conversacionId,
    tituloActual,
    mensajes,
    cargando,
    abriendo,
    errorLista,
    listo,
    cargarLista,
    abrir,
    enviar,
    regenerar,
    detener,
    nueva,
    borrar,
    renombrar,
  };
}
