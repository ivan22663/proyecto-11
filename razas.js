// "Cerebro" etapa 1: fichas verificadas de razas (fichas/razas.json).
// Cuando una pregunta menciona una raza, su ficha se le pasa a la IA como fuente principal.
import { readFileSync } from "node:fs";

const datos = JSON.parse(readFileSync(new URL("./fichas/razas.json", import.meta.url), "utf8"));
const MAX_FICHAS = 3;

export const EMOJI_ESPECIE = {
  vaca: "🐄",
  caballo: "🐎",
  cerdo: "🐖",
  cabra: "🐐",
  oveja: "🐑",
  gallina: "🐔",
};

// Quita tildes, mayúsculas y signos para comparar texto ("Charolés" → "charoles").
export function normalizar(texto) {
  return ` ${String(texto ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim()} `;
}

const fichas = datos.razas;
const porId = new Map(fichas.map((f) => [f.id, f]));

// Lista de (alias normalizado → ficha), los alias más largos primero
// para que "pura sangre arabe" gane sobre "pura sangre".
const indice = fichas
  .flatMap((f) => [f.nombre, ...f.alias].map((a) => ({ alias: normalizar(a), ficha: f })))
  .filter((x) => x.alias.trim().length >= 3)
  .sort((a, b) => b.alias.length - a.alias.length);

/**
 * Busca razas mencionadas en los textos (el primero tiene prioridad: la pregunta actual).
 * Devuelve hasta 3 fichas sin repetir.
 */
export function detectarRazas(textos) {
  const encontradas = [];
  for (const texto of textos) {
    // "BON" solo cuenta escrito en mayúsculas (en minúscula puede ser otra palabra).
    if (/\bBON\b/.test(texto ?? "") && encontradas.length < MAX_FICHAS) {
      const bon = porId.get("bon");
      if (bon && !encontradas.includes(bon)) encontradas.push(bon);
    }
    let t = normalizar(texto);
    for (const { alias, ficha } of indice) {
      if (encontradas.length >= MAX_FICHAS) return encontradas;
      if (t.includes(alias)) {
        if (!encontradas.includes(ficha)) encontradas.push(ficha);
        // Borramos lo encontrado para que "pura sangre arabe" no cuente también como "pura sangre".
        t = t.split(alias).join(" ");
      }
    }
  }
  return encontradas;
}

// Texto que recibe la IA con los datos de las fichas.
export function fichasParaLaIA(lista) {
  if (!lista.length) return "";
  const bloques = lista.map((f) =>
    [
      `### ${f.nombre} (${f.especie})`,
      `- Origen: ${f.origen}`,
      `- Aptitud: ${f.aptitud}`,
      `- Peso adulto: hembra ${f.peso_hembra}; macho ${f.peso_macho}`,
      `- Clima: ${f.clima}`,
      `- En Colombia: ${f.colombia}`,
      `- Temperamento: ${f.temperamento}`,
      `- Producción: ${f.produccion}`,
      `- Alimentación: ${f.alimentacion}`,
      `- Salud (problemas típicos): ${f.salud.join("; ")}`,
      `- Manejo recomendado: ${f.manejo.join("; ")}`,
      `- Ventajas: ${f.ventajas.join("; ")}`,
      `- Desventajas: ${f.desventajas.join("; ")}`,
      `- Ideal para: ${f.ideal_para}`,
    ].join("\n"),
  );
  return `<fichas_de_raza>\nDatos de referencia de las razas mencionadas en esta conversación (rangos aproximados):\n\n${bloques.join("\n\n")}\n</fichas_de_raza>`;
}

// Versión corta para la lista del catálogo.
export function resumenFichas() {
  return fichas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    especie: f.especie,
    emoji: EMOJI_ESPECIE[f.especie] ?? "🐾",
    aptitud: f.aptitud,
  }));
}

export function fichaPorId(id) {
  const f = porId.get(id);
  if (!f) return null;
  const { alias, ...resto } = f;
  return { ...resto, emoji: EMOJI_ESPECIE[f.especie] ?? "🐾" };
}

export const notaFichas = datos.nota;
