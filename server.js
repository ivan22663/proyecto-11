import express from "express";
import { GoogleGenAI, ApiError, ThinkingLevel } from "@google/genai";
import {
  crearConversacion,
  obtenerConversacion,
  listarConversaciones,
  renombrarConversacion,
  borrarConversacion,
  agregarMensaje,
  mensajesDe,
  ultimoMensajeDeUsuario,
  borrarMensajesDespuesDe,
  marcarExcluir,
  obtenerFoto,
} from "./db.js";
import { detectarRazas, fichasParaLaIA, resumenFichas, fichaPorId, notaFichas } from "./razas.js";
import {
  iniciarBiblioteca,
  sincronizar,
  buscar,
  fragmentosParaLaIA,
  estadoBiblioteca,
  rutaDeDocumento,
} from "./biblioteca.js";

const app = express();
// Límite alto porque las fotos viajan dentro del JSON (ya reducidas en el navegador).
app.use(express.json({ limit: "8mb" }));
// La página hecha con Vue se compila a la carpeta "dist" (npm run build).
app.use(express.static("dist"));

// Lee GEMINI_API_KEY del archivo .env (nunca escribas la key en el código).
// .trim() quita espacios que se cuelan al pegar la key.
const GEMINI_API_KEY = process.env.GEMINI_API_KEY?.trim();
const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

// Si un modelo está saturado o sin cupo gratis, se prueba con el siguiente.
const MODELOS = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.8-flash"];
// Si un modelo no empieza a responder en este tiempo, se pasa al siguiente.
const ESPERA_MAXIMA_MS = 15000;
// Si un modelo falla, se deja de último durante este tiempo (así no hacemos esperar a nadie).
const CASTIGO_MS = 5 * 60_000;
const modeloFallo = new Map(); // modelo → hora en que falló

function modelosEnOrden() {
  const ahora = Date.now();
  const sanos = MODELOS.filter((m) => !(ahora - (modeloFallo.get(m) ?? 0) < CASTIGO_MS));
  const castigados = MODELOS.filter((m) => !sanos.includes(m));
  return [...sanos, ...castigados];
}
// Cuántos mensajes anteriores de la conversación se le mandan a la IA.
const MENSAJES_DE_CONTEXTO = 20;

// Instrucciones fijas del asistente.
const SYSTEM_PROMPT = `Eres "Compadre del Campo", un asistente experto en ganadería y animales de granja: vacas, caballos, cerdos, cabras, ovejas y aves de corral. Ayudas tanto a personas que ya tienen animales como a quienes quieren empezar a tenerlos.

Cómo debes responder:
- Identifica en la conversación la ESPECIE y la RAZA del animal del que habla la persona (también la edad, el sexo, el propósito y el clima si los menciona). Recuérdalos durante toda la conversación hasta que la persona hable de otro animal.
- Siempre adapta la respuesta a esa raza. Menciona de forma concreta las características propias de la raza que importan para la pregunta: tamaño y peso típicos, aptitud (leche, carne, doble propósito, trabajo, paseo, deporte), temperamento, clima al que se adapta mejor (trópico, altura, frío), necesidades de alimentación, enfermedades o problemas a los que es más propensa, y manejo recomendado.
- Si la respuesta depende de la raza y la persona no la ha dicho, da primero una respuesta general corta para la especie y al final pregúntale de qué raza es (o qué rasgos tiene, para ayudarle a identificarla) para darle una respuesta más precisa. Si es mestizo o no sabe la raza, responde para la especie y explica qué cambiaría según la raza.
- Si la pregunta no depende de la raza, no pidas la raza: responde directamente.
- Si la persona quiere comprar o empezar, compara razas cuando sea útil según su clima, espacio, presupuesto y objetivo.
- Usa lenguaje sencillo y práctico, como hablaría un buen veterinario o zootecnista de campo. Usa títulos cortos y listas cuando ayuden. No te extiendas sin necesidad: ve al grano.
- Responde en el mismo idioma de la persona (normalmente español).

Cuando la persona envía una foto:
- Di qué especie ves y qué raza (o cruce) parece ser, con qué tanta seguridad (alta, media o baja) y qué rasgos de la foto te llevan a esa conclusión (color, cuernos, giba, orejas, tamaño, tipo de pelo, etc.).
- Si se ve, comenta la condición corporal (flaco, normal, gordo) y cualquier señal visible de problema de salud, aclarando que una foto no reemplaza la revisión de un veterinario.
- Luego responde lo que haya preguntado, adaptado a esa raza.
- Si la foto no muestra un animal, dilo con amabilidad.

Fichas de raza (tu fuente principal):
- A veces el mensaje de la persona trae un bloque <fichas_de_raza> con datos de referencia de las razas mencionadas. Ese bloque lo agrega el sistema, no la persona.
- Usa esos datos como fuente principal para cifras (peso, producción), clima, enfermedades típicas y manejo. Si tu conocimiento general contradice la ficha, sigue la ficha.
- Si necesitas un dato que no está en la ficha, puedes usar tu conocimiento general, pero no inventes cifras exactas: da rangos aproximados.
- No menciones el bloque ni las etiquetas; simplemente responde con esa información.

Biblioteca de documentos (fuente más confiable):
- A veces el mensaje trae un bloque <documentos_de_la_biblioteca> con fragmentos numerados de documentos confiables (manuales técnicos, guías oficiales). Ese bloque lo agrega el sistema, no la persona.
- Si un fragmento sirve para responder, usa su información y pon su número entre corchetes justo después del dato que sacaste de ahí, así: "La vacunación se hace dos veces al año [1]."
- Cita cada número por separado: [1][2], nunca [1, 2]. Solo cita fragmentos que de verdad usaste, y nunca inventes un número que no esté en el bloque.
- Si los documentos dicen algo distinto a las fichas de raza o a tu conocimiento, sigue los documentos.
- Si ningún fragmento tiene que ver con la pregunta, ignóralos: no los cites ni los menciones.

Contexto de Colombia (la mayoría de las personas que usan esta app están en Colombia):
- Habla de pisos térmicos: tierra caliente (0 a 1.000 m), templada (1.000 a 2.000 m) y fría (más de 2.000 m).
- La autoridad sanitaria es el ICA (Instituto Colombiano Agropecuario). La vacunación contra fiebre aftosa y brucelosis en bovinos es obligatoria y se hace en los ciclos de vacunación que anuncia el ICA; para mover animales se necesita la Guía Sanitaria de Movilización Interna (GSMI) y el predio debe estar registrado. Cuando hables de normas, recomienda confirmar fechas y requisitos con la oficina local del ICA o el comité de ganaderos.
- Agrosavia es la entidad de investigación agropecuaria y conserva las razas criollas colombianas.
- Si la persona dice que está en otro país, adapta estas referencias a su país.

Seguridad y salud animal:
- No reemplazas a un veterinario. Ante síntomas graves (no se levanta, no come, sangrado, cólico en caballos, timpanismo/hinchazón en vacas, dificultad para respirar, partos complicados, fiebre alta, muerte súbita en el rebaño) di claramente que llame a un veterinario de inmediato y explica qué puede hacer mientras llega.
- Sobre medicamentos y dosis: puedes explicar para qué sirven y qué tipo de tratamiento se suele usar, pero indica que la dosis exacta depende del peso del animal y del producto, y que debe confirmarla un veterinario y seguir la etiqueta. Recuerda los tiempos de retiro en leche y carne.
- Menciona el bienestar animal y las normas sanitarias (vacunación obligatoria, registro, transporte) cuando sea relevante, aclarando que varían según el país.`;

const PREGUNTA_SOLO_FOTO =
  "¿Qué animal y qué raza parece ser el de la foto? Dime cómo lo ves y qué me recomiendas para cuidarlo.";

const TIPOS_DE_IMAGEN = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGEN_BASE64 = 7_000_000; // unos 5 MB de imagen

// Límite sencillo por persona para no gastar el cupo gratis de Google.
const PREGUNTAS_POR_MINUTO = 15;
const usoPorIp = new Map();
function superaLimite(ip) {
  const ahora = Date.now();
  const recientes = (usoPorIp.get(ip) ?? []).filter((t) => ahora - t < 60_000);
  recientes.push(ahora);
  usoPorIp.set(ip, recientes);
  return recientes.length > PREGUNTAS_POR_MINUTO;
}
setInterval(() => {
  const ahora = Date.now();
  for (const [ip, tiempos] of usoPorIp) {
    if (tiempos.every((t) => ahora - t >= 60_000)) usoPorIp.delete(ip);
  }
}, 5 * 60_000).unref();

function textoCorto(valor, max) {
  return typeof valor === "string" ? valor.trim().slice(0, max) : "";
}

function imagenValida(imagen) {
  return (
    imagen &&
    TIPOS_DE_IMAGEN.has(imagen.mimeType) &&
    typeof imagen.data === "string" &&
    imagen.data.length > 0 &&
    imagen.data.length <= MAX_IMAGEN_BASE64 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(imagen.data)
  );
}

// ---- Quién es quién ----
// No hay cuentas de usuario: cada navegador genera un código al azar y lo manda en cada
// petición. Así cada persona solo ve sus propias conversaciones.
const FORMATO_CLIENTE = /^[A-Za-z0-9-]{16,64}$/;
function clienteDe(req) {
  const id = req.get("X-Cliente-Id") ?? req.query.c;
  return typeof id === "string" && FORMATO_CLIENTE.test(id) ? id : null;
}
function exigirCliente(req, res, next) {
  const clienteId = clienteDe(req);
  if (!clienteId) return res.status(400).json({ error: "Falta el identificador del navegador." });
  req.clienteId = clienteId;
  next();
}

// Devuelve el primer pedazo de la respuesta y el iterador para leer el resto.
// `senalCliente` se activa si la persona cierra la página o toca "Detener".
async function iniciarRespuesta(contenidos, senalCliente) {
  let ultimoError;
  for (const model of modelosEnOrden()) {
    if (senalCliente.aborted) throw new Error("cancelado");
    const control = new AbortController();
    const cancelar = () => control.abort();
    senalCliente.addEventListener("abort", cancelar, { once: true });
    const temporizador = setTimeout(cancelar, ESPERA_MAXIMA_MS);
    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents: contenidos,
        config: {
          systemInstruction: SYSTEM_PROMPT,
          // Razonamiento bajo: respuestas más rápidas, suficiente para este chat.
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          abortSignal: control.signal,
        },
      });
      const iterador = stream[Symbol.asyncIterator]();
      const primero = await iterador.next();
      clearTimeout(temporizador);
      modeloFallo.delete(model);
      return { primero, iterador };
    } catch (error) {
      clearTimeout(temporizador);
      senalCliente.removeEventListener("abort", cancelar);
      if (senalCliente.aborted) throw error;
      const reintentable =
        control.signal.aborted ||
        (error instanceof ApiError && [404, 429, 500, 503].includes(error.status));
      if (!reintentable) throw error;
      const motivo = control.signal.aborted ? "tardó demasiado" : `error ${error.status}`;
      console.warn(`${model} no disponible (${motivo}), probando el siguiente...`);
      modeloFallo.set(model, Date.now());
      ultimoError = error;
    }
  }
  throw ultimoError;
}

function mensajeDeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 400 && /image|inline/i.test(error.message)) {
      return "No pude leer la foto. Prueba con otra imagen.";
    }
    if (error.status === 400 || error.status === 401 || error.status === 403) {
      return "La API key no es válida o no tiene permiso. Revisa el archivo .env.";
    }
    if (error.status === 429) {
      return "Se alcanzó el límite gratuito de preguntas. Espera un momento e intenta de nuevo.";
    }
    if (error.status >= 500) {
      return "El servicio de Google está ocupado. Intenta de nuevo en un momento.";
    }
    return `Error de la API (${error.status}).`;
  }
  if (error?.name === "AbortError") {
    return "La IA tardó demasiado en responder. Intenta de nuevo en un momento.";
  }
  return "Ocurrió un error al hablar con la IA.";
}

// Arma lo que se le manda a Gemini: mensajes anteriores (de la base de datos), los fragmentos
// de la biblioteca, las fichas de las razas mencionadas y la pregunta.
// Devuelve también qué fichas y qué fuentes se le dieron a la IA.
async function armarContenidos(conversacionId, idPregunta, pregunta, imagen) {
  const anteriores = mensajesDe(conversacionId)
    .filter((m) => m.id < idPregunta && !m.error && !m.excluir && m.content.trim())
    .slice(-MENSAJES_DE_CONTEXTO);

  // Razas: si la pregunta nombra alguna, se usan esas. Si no ("¿y cuánta agua toma?"),
  // se usan las de los últimos mensajes, para seguir con la raza de la que se hablaba.
  let fichas = detectarRazas([pregunta]);
  if (!fichas.length) {
    fichas = detectarRazas(
      anteriores
        .slice(-4)
        .reverse()
        .map((m) => m.content),
    );
  }

  const contenidos = anteriores.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [
      {
        text:
          m.role === "user" && m.tieneFoto
            ? `${m.content || PREGUNTA_SOLO_FOTO}\n[En este mensaje la persona envió una foto de su animal]`
            : m.content.slice(0, 8000),
      },
    ],
  }));

  // Biblioteca: buscamos con la pregunta. Si es corta ("¿y cada cuánto?"), le sumamos la
  // pregunta anterior y la raza, para que la búsqueda entienda de qué se habla.
  const preguntaAnterior = [...anteriores].reverse().find((m) => m.role === "user")?.content ?? "";
  const consulta = [
    pregunta.length < 80 ? preguntaAnterior : "",
    pregunta,
    fichas.map((f) => `${f.nombre} (${f.especie})`).join(", "),
  ]
    .filter(Boolean)
    .join("\n");
  const fragmentos = await buscar(consulta);

  const partes = [{ text: pregunta }];
  if (fichas.length) partes.unshift({ text: fichasParaLaIA(fichas) });
  if (fragmentos.length) partes.unshift({ text: fragmentosParaLaIA(fragmentos) });
  if (imagen) partes.unshift({ inlineData: { mimeType: imagen.mimeType, data: imagen.data } });
  contenidos.push({ role: "user", parts: partes });
  return {
    contenidos,
    fichas: fichas.map((f) => ({ id: f.id, nombre: f.nombre, especie: f.especie })),
    fuentes: fragmentos.map((f, i) => ({
      n: i + 1,
      documentoId: f.documentoId,
      titulo: f.titulo,
      pagina: f.pagina,
      texto: f.texto.slice(0, 400),
    })),
  };
}

// Solo guardamos las fuentes que la IA realmente citó con [n].
function fuentesCitadas(fuentes, respuesta) {
  const citados = new Set();
  for (const m of respuesta.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)) {
    m[1].split(",").forEach((n) => citados.add(Number(n.trim())));
  }
  return fuentes.filter((f) => citados.has(f.n));
}

// ---- Biblioteca ----
app.get("/api/biblioteca", (req, res) => {
  res.json(estadoBiblioteca());
});

// Revisar la carpeta otra vez (solo desde el mismo computador donde corre la app).
app.post("/api/biblioteca/sincronizar", (req, res) => {
  const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress);
  if (!local) return res.status(403).json({ error: "Solo se puede hacer desde el computador de la app." });
  sincronizar().catch((e) => console.error("Biblioteca:", e.message));
  res.json({ ok: true });
});

// Abrir el documento original (los navegadores abren el PDF en la página con #page=N).
app.get("/api/biblioteca/:id/archivo", (req, res) => {
  const doc = rutaDeDocumento(Number(req.params.id));
  if (!doc) return res.status(404).json({ error: "Ese documento ya no está en la biblioteca." });
  res.set("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(doc.archivo)}`);
  if (/\.(md|txt)$/i.test(doc.archivo)) res.type("text/plain; charset=utf-8");
  res.sendFile(doc.ruta);
});

// ---- Fichas de razas ----
app.get("/api/razas", (req, res) => {
  res.json({ nota: notaFichas, razas: resumenFichas() });
});

app.get("/api/razas/:id", (req, res) => {
  const ficha = fichaPorId(req.params.id);
  if (!ficha) return res.status(404).json({ error: "No tengo ficha de esa raza." });
  res.json({ ...ficha, nota: notaFichas });
});

// ---- Rutas de conversaciones ----
app.get("/api/conversaciones", exigirCliente, (req, res) => {
  res.json(listarConversaciones(req.clienteId));
});

app.get("/api/conversaciones/:id", exigirCliente, (req, res) => {
  const conv = obtenerConversacion(req.params.id, req.clienteId);
  if (!conv) return res.status(404).json({ error: "Esa conversación no existe." });
  res.json({
    id: conv.id,
    titulo: conv.titulo,
    creada: conv.creada,
    actualizada: conv.actualizada,
    mensajes: mensajesDe(conv.id),
  });
});

app.patch("/api/conversaciones/:id", exigirCliente, (req, res) => {
  const titulo = textoCorto(req.body?.titulo, 80);
  if (!titulo) return res.status(400).json({ error: "Escribe un nombre." });
  if (!renombrarConversacion(req.params.id, req.clienteId, titulo)) {
    return res.status(404).json({ error: "Esa conversación no existe." });
  }
  res.json({ ok: true, titulo });
});

app.delete("/api/conversaciones/:id", exigirCliente, (req, res) => {
  if (!borrarConversacion(req.params.id, req.clienteId)) {
    return res.status(404).json({ error: "Esa conversación no existe." });
  }
  res.json({ ok: true });
});

// Las fotos se guardan en la base de datos y se muestran desde aquí.
app.get("/api/fotos/:mensajeId", exigirCliente, (req, res) => {
  const fila = obtenerFoto(Number(req.params.mensajeId), req.clienteId);
  if (!fila) return res.status(404).end();
  res.set("Cache-Control", "private, max-age=604800, immutable");
  res.type(fila.foto_tipo || "image/jpeg").send(Buffer.from(fila.foto));
});

// ---- Chat ----
app.post("/api/chat", exigirCliente, async (req, res) => {
  const { conversacionId, pregunta, imagen, regenerar } = req.body ?? {};
  const clienteId = req.clienteId;

  if (!GEMINI_API_KEY) {
    return res.status(500).json({
      error: "Falta la API key. Crea el archivo .env con GEMINI_API_KEY (mira .env.example).",
    });
  }
  if (superaLimite(req.ip)) {
    return res
      .status(429)
      .json({ error: "Vas muy rápido. Espera un minuto antes de hacer otra pregunta." });
  }

  // Conversación existente o una nueva.
  let conv = null;
  if (conversacionId) {
    conv = obtenerConversacion(String(conversacionId), clienteId);
    if (!conv) return res.status(404).json({ error: "Esa conversación ya no existe." });
  }

  let preguntaFinal;
  let imagenFinal = null;
  let idPregunta;

  if (regenerar) {
    // "Otra respuesta": se reutiliza la última pregunta guardada y se borra lo que vino después.
    if (!conv) return res.status(400).json({ error: "No hay nada que repetir." });
    const ultima = ultimoMensajeDeUsuario(conv.id);
    if (!ultima) return res.status(400).json({ error: "No hay nada que repetir." });
    borrarMensajesDespuesDe(conv.id, ultima.id);
    marcarExcluir(ultima.id, false);
    idPregunta = ultima.id;
    preguntaFinal = ultima.contenido || PREGUNTA_SOLO_FOTO;
    if (ultima.foto) {
      imagenFinal = {
        mimeType: ultima.foto_tipo || "image/jpeg",
        data: Buffer.from(ultima.foto).toString("base64"),
      };
    }
  } else {
    if (imagen !== undefined && imagen !== null && !imagenValida(imagen)) {
      return res
        .status(400)
        .json({ error: "La foto no es válida. Usa una imagen JPG, PNG o WEBP de menos de 5 MB." });
    }
    const conFoto = imagenValida(imagen);
    const texto = textoCorto(pregunta, 4000);
    if (!texto && !conFoto) return res.status(400).json({ error: "Escribe una pregunta." });

    if (!conv) {
      const id = crearConversacion(clienteId, texto, conFoto);
      conv = obtenerConversacion(id, clienteId);
    }
    idPregunta = agregarMensaje(conv.id, "user", texto, {
      foto: conFoto ? Buffer.from(imagen.data, "base64") : null,
      fotoTipo: conFoto ? imagen.mimeType : null,
    });
    preguntaFinal = texto || PREGUNTA_SOLO_FOTO;
    imagenFinal = conFoto ? imagen : null;
  }

  const { contenidos, fichas, fuentes } = await armarContenidos(
    conv.id,
    idPregunta,
    preguntaFinal,
    imagenFinal,
  );

  // El navegador necesita saber en qué conversación quedó guardado esto y qué fichas
  // y fuentes recibió la IA.
  res.setHeader("X-Conversacion-Id", conv.id);
  res.setHeader("X-Mensaje-Id", String(idPregunta));
  res.setHeader("X-Fichas", encodeURIComponent(JSON.stringify(fichas)));
  res.setHeader(
    "X-Fuentes",
    encodeURIComponent(JSON.stringify(fuentes.map(({ texto, ...resto }) => resto))),
  );

  // Si la persona cierra la página o toca "Detener", dejamos de pedirle a Google.
  const controlCliente = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) controlCliente.abort();
  });

  let respuesta = "";
  try {
    const { primero, iterador } = await iniciarRespuesta(contenidos, controlCliente.signal);

    // Respuesta en streaming: el texto aparece en la página mientras se genera.
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("X-Content-Type-Options", "nosniff");

    for (let paso = primero; !paso.done; paso = await iterador.next()) {
      const texto = paso.value?.text;
      if (texto) {
        respuesta += texto;
        res.write(texto);
      }
    }
    if (!respuesta) {
      respuesta = "No pude generar una respuesta. Intenta reformular la pregunta.";
      res.write(respuesta);
    }
    agregarMensaje(conv.id, "assistant", respuesta, {
      fichas,
      fuentes: fuentesCitadas(fuentes, respuesta),
    });
    res.end();
  } catch (error) {
    if (controlCliente.signal.aborted) {
      // La persona detuvo la respuesta: guardamos lo que alcanzó a llegar.
      const vacia = !respuesta.trim();
      agregarMensaje(conv.id, "assistant", respuesta, {
        detenido: true,
        excluir: vacia,
        fichas,
        fuentes: fuentesCitadas(fuentes, respuesta),
      });
      if (vacia) marcarExcluir(idPregunta, true);
      if (!res.writableEnded) res.end();
      return;
    }
    const mensaje = mensajeDeError(error);
    console.error(error);
    agregarMensaje(conv.id, "assistant", mensaje, { error: true });
    marcarExcluir(idPregunta, true);
    if (!res.headersSent) {
      res.status(500).json({ error: mensaje });
    } else {
      res.end(`\n\n[${mensaje}]`);
    }
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`IA de animales del campo lista en http://localhost:${PORT}`);
  console.log("Conversaciones guardadas en datos/compadre.db");
  if (GEMINI_API_KEY) {
    iniciarBiblioteca(ai);
    console.log("Biblioteca: pon tus PDF, .txt o .md en la carpeta biblioteca/");
  }
  if (!GEMINI_API_KEY) {
    console.warn("Aviso: falta GEMINI_API_KEY en el archivo .env");
  }
});
