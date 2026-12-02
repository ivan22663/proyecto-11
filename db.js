// Base de datos SQLite (viene incluida en Node, no hay que instalar nada).
// Se guarda en el archivo datos/compadre.db
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";

mkdirSync("datos", { recursive: true });
export const db = new DatabaseSync("datos/compadre.db");

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS conversaciones (
    id          TEXT PRIMARY KEY,
    cliente_id  TEXT NOT NULL,
    titulo      TEXT NOT NULL,
    creada      INTEGER NOT NULL,
    actualizada INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_conversaciones_cliente
    ON conversaciones (cliente_id, actualizada DESC);

  CREATE TABLE IF NOT EXISTS mensajes (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    conversacion_id TEXT NOT NULL REFERENCES conversaciones(id) ON DELETE CASCADE,
    rol             TEXT NOT NULL CHECK (rol IN ('user', 'assistant')),
    contenido       TEXT NOT NULL DEFAULT '',
    foto            BLOB,
    foto_tipo       TEXT,
    error           INTEGER NOT NULL DEFAULT 0,
    detenido        INTEGER NOT NULL DEFAULT 0,
    excluir         INTEGER NOT NULL DEFAULT 0,
    creado          INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_mensajes_conversacion
    ON mensajes (conversacion_id, id);

  -- Biblioteca (cerebro etapa 2): documentos confiables y sus fragmentos con "huella" (embedding).
  CREATE TABLE IF NOT EXISTS documentos (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    archivo     TEXT NOT NULL UNIQUE,
    titulo      TEXT NOT NULL,
    autor       TEXT,
    anio        TEXT,
    url         TEXT,
    paginas     INTEGER,
    hash        TEXT,
    estado      TEXT NOT NULL DEFAULT 'pendiente',
    error       TEXT,
    fragmentos  INTEGER NOT NULL DEFAULT 0,
    indexado    INTEGER
  );

  CREATE TABLE IF NOT EXISTS fragmentos (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    documento_id  INTEGER NOT NULL REFERENCES documentos(id) ON DELETE CASCADE,
    pagina        INTEGER,
    texto         TEXT NOT NULL,
    embedding     BLOB NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_fragmentos_documento ON fragmentos (documento_id);
`);

// Actualizaciones de la estructura para bases de datos que ya existían.
const columnas = db.prepare("PRAGMA table_info(mensajes)").all().map((c) => c.name);
if (!columnas.includes("fichas")) {
  // Qué fichas de raza usó la IA en cada respuesta (lista en JSON).
  db.exec("ALTER TABLE mensajes ADD COLUMN fichas TEXT");
}
if (!columnas.includes("fuentes")) {
  // Qué documentos de la biblioteca citó la IA en cada respuesta (lista en JSON).
  db.exec("ALTER TABLE mensajes ADD COLUMN fuentes TEXT");
}

const sql = {
  crearConversacion: db.prepare(
    "INSERT INTO conversaciones (id, cliente_id, titulo, creada, actualizada) VALUES (?, ?, ?, ?, ?)",
  ),
  conversacion: db.prepare("SELECT * FROM conversaciones WHERE id = ? AND cliente_id = ?"),
  listar: db.prepare(`
    SELECT c.id, c.titulo, c.creada, c.actualizada,
           (SELECT COUNT(*) FROM mensajes m WHERE m.conversacion_id = c.id) AS cantidad
    FROM conversaciones c
    WHERE c.cliente_id = ?
    ORDER BY c.actualizada DESC
    LIMIT 100
  `),
  tocar: db.prepare("UPDATE conversaciones SET actualizada = ? WHERE id = ?"),
  renombrar: db.prepare("UPDATE conversaciones SET titulo = ? WHERE id = ? AND cliente_id = ?"),
  borrar: db.prepare("DELETE FROM conversaciones WHERE id = ? AND cliente_id = ?"),

  agregarMensaje: db.prepare(`
    INSERT INTO mensajes (conversacion_id, rol, contenido, foto, foto_tipo, error, detenido, excluir, fichas, fuentes, creado)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),
  mensajes: db.prepare(`
    SELECT id, rol, contenido, foto IS NOT NULL AS tiene_foto, error, detenido, excluir, fichas, fuentes, creado
    FROM mensajes WHERE conversacion_id = ? ORDER BY id
  `),
  ultimoDeUsuario: db.prepare(`
    SELECT id, contenido, foto, foto_tipo FROM mensajes
    WHERE conversacion_id = ? AND rol = 'user' ORDER BY id DESC LIMIT 1
  `),
  borrarDespuesDe: db.prepare("DELETE FROM mensajes WHERE conversacion_id = ? AND id > ?"),
  marcarExcluir: db.prepare("UPDATE mensajes SET excluir = ? WHERE id = ?"),
  foto: db.prepare(`
    SELECT m.foto, m.foto_tipo FROM mensajes m
    JOIN conversaciones c ON c.id = m.conversacion_id
    WHERE m.id = ? AND c.cliente_id = ? AND m.foto IS NOT NULL
  `),
};

function tituloDesde(texto, conFoto) {
  const limpio = (texto || "").replace(/\s+/g, " ").trim();
  if (!limpio) return conFoto ? "📷 Foto de un animal" : "Conversación nueva";
  return limpio.length > 60 ? limpio.slice(0, 57).trimEnd() + "…" : limpio;
}

export function crearConversacion(clienteId, primeraPregunta, conFoto) {
  const id = randomUUID();
  const ahora = Date.now();
  sql.crearConversacion.run(id, clienteId, tituloDesde(primeraPregunta, conFoto), ahora, ahora);
  return id;
}

export function obtenerConversacion(id, clienteId) {
  return sql.conversacion.get(id, clienteId);
}

export function listarConversaciones(clienteId) {
  return sql.listar.all(clienteId);
}

export function renombrarConversacion(id, clienteId, titulo) {
  return sql.renombrar.run(titulo, id, clienteId).changes > 0;
}

export function borrarConversacion(id, clienteId) {
  return sql.borrar.run(id, clienteId).changes > 0;
}

export function agregarMensaje(conversacionId, rol, contenido, opciones = {}) {
  const {
    foto = null,
    fotoTipo = null,
    error = false,
    detenido = false,
    excluir = false,
    fichas = [],
    fuentes = [],
  } = opciones;
  const ahora = Date.now();
  const r = sql.agregarMensaje.run(
    conversacionId,
    rol,
    contenido,
    foto,
    fotoTipo,
    error ? 1 : 0,
    detenido ? 1 : 0,
    excluir ? 1 : 0,
    fichas.length ? JSON.stringify(fichas) : null,
    fuentes.length ? JSON.stringify(fuentes) : null,
    ahora,
  );
  sql.tocar.run(ahora, conversacionId);
  return Number(r.lastInsertRowid);
}

export function mensajesDe(conversacionId) {
  return sql.mensajes.all(conversacionId).map((m) => ({
    id: m.id,
    role: m.rol,
    content: m.contenido,
    tieneFoto: !!m.tiene_foto,
    error: !!m.error,
    detenido: !!m.detenido,
    excluir: !!m.excluir,
    fichas: leerFichas(m.fichas),
    fuentes: leerFichas(m.fuentes),
    creado: m.creado,
  }));
}

function leerFichas(texto) {
  if (!texto) return [];
  try {
    const lista = JSON.parse(texto);
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

export function ultimoMensajeDeUsuario(conversacionId) {
  return sql.ultimoDeUsuario.get(conversacionId);
}

// Para "Otra respuesta": borra lo que vino después de la última pregunta.
export function borrarMensajesDespuesDe(conversacionId, mensajeId) {
  sql.borrarDespuesDe.run(conversacionId, mensajeId);
}

export function marcarExcluir(mensajeId, excluir) {
  sql.marcarExcluir.run(excluir ? 1 : 0, mensajeId);
}

export function obtenerFoto(mensajeId, clienteId) {
  return sql.foto.get(mensajeId, clienteId);
}
