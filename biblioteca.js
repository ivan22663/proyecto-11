// "Cerebro" etapa 2: biblioteca de documentos confiables.
//
// 1. Pones PDFs, .txt o .md en la carpeta biblioteca/
// 2. La app los lee, los divide en fragmentos y le saca a cada uno una "huella"
//    (embedding) con Google. Todo se guarda en la base de datos.
// 3. En cada pregunta se buscan los fragmentos con la huella más parecida a la
//    pregunta y se le pasan a la IA, que responde citándolos así: [1].
import { readdirSync, readFileSync, statSync, mkdirSync, existsSync, watch } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { extractText, getDocumentProxy, getMeta } from "unpdf";
import { db } from "./db.js";

export const CARPETA = path.resolve("biblioteca");
const EXTENSIONES = new Set([".pdf", ".txt", ".md"]);
const MODELO_HUELLAS = "gemini-embedding-001";
const DIMENSIONES = 768;
const TAMANO_FRAGMENTO = 1000; // letras por fragmento
const SOLAPE = 150; // letras que se repiten entre fragmentos para no cortar ideas
const LOTE = 50; // fragmentos por llamada a Google
const PARECIDO_MINIMO = 0.6; // de 0 a 1: qué tan parecido debe ser un fragmento para usarlo
const MAX_RESULTADOS = 4;

mkdirSync(CARPETA, { recursive: true });

let ai = null;
let indexando = false;
let pendiente = false;
let cache = []; // fragmentos en memoria: { id, documentoId, titulo, pagina, texto, vector }

const sql = {
  documentos: db.prepare("SELECT * FROM documentos ORDER BY titulo COLLATE NOCASE"),
  documentoPorArchivo: db.prepare("SELECT * FROM documentos WHERE archivo = ?"),
  documento: db.prepare("SELECT * FROM documentos WHERE id = ?"),
  crear: db.prepare("INSERT INTO documentos (archivo, titulo, estado) VALUES (?, ?, 'pendiente')"),
  metadatos: db.prepare("UPDATE documentos SET titulo = ?, autor = ?, anio = ?, url = ? WHERE id = ?"),
  estado: db.prepare("UPDATE documentos SET estado = ?, error = ? WHERE id = ?"),
  listo: db.prepare(
    "UPDATE documentos SET estado = 'listo', error = NULL, paginas = ?, hash = ?, fragmentos = ?, indexado = ? WHERE id = ?",
  ),
  borrarFragmentos: db.prepare("DELETE FROM fragmentos WHERE documento_id = ?"),
  agregarFragmento: db.prepare(
    "INSERT INTO fragmentos (documento_id, pagina, texto, embedding) VALUES (?, ?, ?, ?)",
  ),
  borrarDocumento: db.prepare("DELETE FROM documentos WHERE id = ?"),
  todosLosFragmentos: db.prepare(`
    SELECT f.id, f.documento_id, f.pagina, f.texto, f.embedding, d.titulo
    FROM fragmentos f JOIN documentos d ON d.id = f.documento_id
    WHERE d.estado = 'listo'
  `),
};

// ---- Utilidades ----
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function tituloDesdeArchivo(archivo) {
  const base = path.basename(archivo, path.extname(archivo)).replace(/[_-]+/g, " ").trim();
  return base.charAt(0).toUpperCase() + base.slice(1);
}

// Datos opcionales de cada documento en biblioteca/fuentes.json:
// { "manual.pdf": { "titulo": "...", "autor": "ICA", "anio": "2023", "url": "https://..." } }
function leerFuentesJson() {
  const ruta = path.join(CARPETA, "fuentes.json");
  if (!existsSync(ruta)) return {};
  try {
    return JSON.parse(readFileSync(ruta, "utf8"));
  } catch (e) {
    console.warn("biblioteca/fuentes.json tiene un error de formato:", e.message);
    return {};
  }
}

function limpiar(texto) {
  return texto
    .replace(/\u0000/g, "")
    .replace(/-\n(?=\p{Ll})/gu, "") // une palabras cortadas con guion al final de línea
    .replace(/\s+/g, " ")
    .trim();
}

// Divide un texto largo en pedazos de ~1000 letras, cortando en puntos cuando se puede.
function dividir(texto) {
  const partes = [];
  let inicio = 0;
  while (inicio < texto.length) {
    let fin = Math.min(inicio + TAMANO_FRAGMENTO, texto.length);
    if (fin < texto.length) {
      const punto = texto.lastIndexOf(". ", fin);
      if (punto > inicio + TAMANO_FRAGMENTO * 0.5) fin = punto + 1;
    }
    const parte = texto.slice(inicio, fin).trim();
    if (parte.length >= 80) partes.push(parte);
    if (fin >= texto.length) break;
    inicio = Math.max(fin - SOLAPE, inicio + 1);
  }
  return partes;
}

function normalizarVector(valores) {
  const v = Float32Array.from(valores);
  let suma = 0;
  for (const x of v) suma += x * x;
  const norma = Math.sqrt(suma) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= norma;
  return v;
}

async function huellas(textos, tipo) {
  // Las búsquedas de preguntas no pueden hacer esperar a la persona: máximo 2 intentos rápidos.
  const esPregunta = tipo === "RETRIEVAL_QUERY";
  const maxIntentos = esPregunta ? 2 : 6;
  for (let intento = 1; ; intento++) {
    try {
      const r = await ai.models.embedContent({
        model: MODELO_HUELLAS,
        contents: textos,
        config: { taskType: tipo, outputDimensionality: DIMENSIONES },
      });
      if (r.embeddings?.length !== textos.length) throw new Error("Google devolvió menos huellas de las pedidas.");
      return r.embeddings.map((e) => normalizarVector(e.values));
    } catch (e) {
      // 429 = límite gratuito por minuto: esperamos y reintentamos.
      if (intento < maxIntentos && (e.status === 429 || e.status >= 500)) {
        const pausa = esPregunta ? 1_500 : Math.min(60_000, 10_000 * intento);
        if (!esPregunta) {
          console.log(`  (límite gratuito de Google: esperando ${pausa / 1000} s y sigo…)`);
        }
        await esperar(pausa);
        continue;
      }
      throw e;
    }
  }
}

// ---- Leer documentos ----
async function leerPaginas(ruta) {
  const ext = path.extname(ruta).toLowerCase();
  const datos = readFileSync(ruta);
  if (ext === ".pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(datos));
    let tituloPdf = null;
    try {
      tituloPdf = (await getMeta(pdf)).info?.Title?.trim() || null;
    } catch {
      // sin metadatos
    }
    const { text } = await extractText(pdf, { mergePages: false });
    return { paginas: text.map((t, i) => ({ numero: i + 1, texto: limpiar(t) })), tituloPdf };
  }
  // .txt y .md: todo el texto, sin números de página
  return { paginas: [{ numero: null, texto: limpiar(datos.toString("utf8")) }], tituloPdf: null };
}

async function indexarDocumento(doc, ruta, hash) {
  sql.estado.run("indexando", null, doc.id);
  const { paginas, tituloPdf } = await leerPaginas(ruta);

  // Si no hay título en fuentes.json, usamos el del PDF (si es razonable) o el nombre del archivo.
  if (doc.titulo === tituloDesdeArchivo(doc.archivo) && tituloPdf && tituloPdf.length > 4 && tituloPdf.length < 150) {
    sql.metadatos.run(tituloPdf, doc.autor, doc.anio, doc.url, doc.id);
    doc.titulo = tituloPdf;
  }

  const fragmentos = paginas.flatMap((p) => dividir(p.texto).map((texto) => ({ pagina: p.numero, texto })));
  if (!fragmentos.length) {
    throw new Error(
      "No se encontró texto. Si es un PDF escaneado (fotos de páginas), hay que pasarlo por un programa de reconocimiento de texto (OCR) primero.",
    );
  }

  // Sacamos las huellas por lotes y guardamos todo junto al final.
  const vectores = [];
  for (let i = 0; i < fragmentos.length; i += LOTE) {
    const lote = fragmentos.slice(i, i + LOTE);
    vectores.push(...(await huellas(lote.map((f) => `${doc.titulo}\n${f.texto}`), "RETRIEVAL_DOCUMENT")));
    console.log(`  ${doc.archivo}: ${Math.min(i + LOTE, fragmentos.length)}/${fragmentos.length} fragmentos`);
  }

  db.exec("BEGIN");
  try {
    sql.borrarFragmentos.run(doc.id);
    fragmentos.forEach((f, i) => {
      sql.agregarFragmento.run(doc.id, f.pagina, f.texto, Buffer.from(vectores[i].buffer));
    });
    sql.listo.run(paginas.length, hash, fragmentos.length, Date.now(), doc.id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

function cargarCache() {
  cache = sql.todosLosFragmentos.all().map((f) => ({
    id: f.id,
    documentoId: f.documento_id,
    titulo: f.titulo,
    pagina: f.pagina,
    texto: f.texto,
    vector: new Float32Array(new Uint8Array(f.embedding).buffer),
  }));
}

// Revisa la carpeta: indexa lo nuevo o cambiado y olvida lo que se borró.
export async function sincronizar() {
  if (!ai) return;
  if (indexando) {
    pendiente = true;
    return;
  }
  indexando = true;
  try {
    const fuentes = leerFuentesJson();
    const archivos = readdirSync(CARPETA).filter(
      (a) => EXTENSIONES.has(path.extname(a).toLowerCase()) && statSync(path.join(CARPETA, a)).isFile(),
    );

    // Documentos que ya no están en la carpeta
    for (const doc of sql.documentos.all()) {
      if (!archivos.includes(doc.archivo)) {
        sql.borrarDocumento.run(doc.id);
        console.log(`Biblioteca: se quitó "${doc.archivo}"`);
      }
    }

    for (const archivo of archivos) {
      const ruta = path.join(CARPETA, archivo);
      const hash = createHash("sha1").update(readFileSync(ruta)).digest("hex");
      let doc = sql.documentoPorArchivo.get(archivo);
      if (!doc) {
        sql.crear.run(archivo, tituloDesdeArchivo(archivo));
        doc = sql.documentoPorArchivo.get(archivo);
      }

      // Datos de fuentes.json (se pueden cambiar sin volver a indexar)
      const extra = fuentes[archivo] ?? {};
      const titulo = extra.titulo || doc.titulo || tituloDesdeArchivo(archivo);
      sql.metadatos.run(titulo, extra.autor ?? doc.autor, String(extra.anio ?? doc.anio ?? "") || null, extra.url ?? doc.url, doc.id);
      doc = sql.documento.get(doc.id);

      if (doc.estado === "listo" && doc.hash === hash) continue;

      console.log(`Biblioteca: indexando "${archivo}"…`);
      try {
        await indexarDocumento(doc, ruta, hash);
        cargarCache(); // ya se puede buscar en este documento, sin esperar a los demás
        console.log(`Biblioteca: "${archivo}" listo.`);
      } catch (e) {
        console.error(`Biblioteca: error con "${archivo}":`, e.message);
        sql.estado.run("error", String(e.message).slice(0, 300), doc.id);
      }
    }
    cargarCache();
  } finally {
    indexando = false;
    if (pendiente) {
      pendiente = false;
      sincronizar();
    }
  }
}

// ---- Búsqueda ----
export async function buscar(consulta) {
  if (!ai || !cache.length || !consulta.trim()) return [];
  let q;
  try {
    // Si Google tarda más de 8 segundos, respondemos sin biblioteca esta vez.
    [q] = await Promise.race([
      huellas([consulta.slice(0, 2000)], "RETRIEVAL_QUERY"),
      esperar(8_000).then(() => {
        throw new Error("la búsqueda tardó demasiado");
      }),
    ]);
  } catch (e) {
    console.warn("Biblioteca: no se pudo buscar:", e.message);
    return [];
  }
  const puntajes = cache.map((f) => {
    let s = 0;
    for (let i = 0; i < q.length; i++) s += q[i] * f.vector[i];
    return { f, s };
  });
  puntajes.sort((a, b) => b.s - a.s);

  const elegidos = [];
  for (const { f, s } of puntajes) {
    if (s < PARECIDO_MINIMO || elegidos.length >= MAX_RESULTADOS) break;
    // Evita dos fragmentos casi iguales de la misma página (por el solape).
    if (elegidos.some((e) => e.documentoId === f.documentoId && e.pagina === f.pagina && Math.abs(e.id - f.id) === 1)) continue;
    elegidos.push({ ...f, puntaje: s });
  }
  return elegidos.map((f) => ({
    id: f.id,
    documentoId: f.documentoId,
    titulo: f.titulo,
    pagina: f.pagina,
    texto: f.texto,
    puntaje: Number(f.puntaje.toFixed(3)),
  }));
}

// Texto que recibe la IA con los fragmentos numerados.
export function fragmentosParaLaIA(lista) {
  if (!lista.length) return "";
  const bloques = lista.map(
    (f, i) => `[${i + 1}] ${f.titulo}${f.pagina ? `, página ${f.pagina}` : ""}:\n"${f.texto}"`,
  );
  return `<documentos_de_la_biblioteca>\nFragmentos de documentos confiables que podrían servir para esta pregunta:\n\n${bloques.join("\n\n")}\n</documentos_de_la_biblioteca>`;
}

// ---- Para la página ----
export function estadoBiblioteca() {
  return {
    indexando,
    carpeta: CARPETA,
    documentos: sql.documentos.all().map((d) => ({
      id: d.id,
      archivo: d.archivo,
      titulo: d.titulo,
      autor: d.autor,
      anio: d.anio,
      url: d.url,
      paginas: d.paginas,
      fragmentos: d.fragmentos,
      estado: d.estado,
      error: d.error,
    })),
  };
}

export function rutaDeDocumento(id) {
  const doc = sql.documento.get(id);
  if (!doc) return null;
  const ruta = path.join(CARPETA, doc.archivo);
  return existsSync(ruta) ? { ruta, archivo: doc.archivo } : null;
}

// ---- Arranque ----
export function iniciarBiblioteca(clienteIA) {
  ai = clienteIA;
  cargarCache();
  sincronizar().catch((e) => console.error("Biblioteca:", e.message));

  // Si agregas, cambias o borras archivos con la app abierta, se actualiza sola.
  let temporizador = null;
  try {
    watch(CARPETA, () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(() => sincronizar().catch((e) => console.error("Biblioteca:", e.message)), 3000);
    });
  } catch (e) {
    console.warn("Biblioteca: no se puede vigilar la carpeta; reinicia la app al agregar documentos.", e.message);
  }
}
