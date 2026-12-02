import { marked } from "marked";
import DOMPurify from "dompurify";

// Los enlaces que escriba la IA se abren en otra pestaña.
DOMPurify.addHook("afterSanitizeAttributes", (nodo) => {
  if (nodo.tagName === "A") {
    nodo.setAttribute("target", "_blank");
    nodo.setAttribute("rel", "noopener noreferrer");
  }
});

export function aHtml(texto) {
  const html = marked.parse(texto, { breaks: true, gfm: true })
    // Citas de la biblioteca: "[1]" → número pequeño. "[1, 2]" también.
    .replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (_, nums) =>
      nums
        .split(",")
        .map((n) => `<sup class="cita" title="Fuente ${n.trim()}">${n.trim()}</sup>`)
        .join(""),
    );
  return DOMPurify.sanitize(html);
}

// Números de fuente citados en un texto ("... [1] ... [2][3]" → {1, 2, 3}).
export function numerosCitados(texto) {
  const citados = new Set();
  for (const m of texto.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)) {
    m[1].split(",").forEach((n) => citados.add(Number(n.trim())));
  }
  return citados;
}

// Texto sin símbolos de formato, para leerlo en voz alta o copiarlo limpio.
export function aTextoPlano(texto) {
  return texto
    .replace(/\[\d+(?:\s*,\s*\d+)*\]/g, "") // sin números de cita al leer o copiar
    .replace(/```[\s\S]*?```/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\|?[\s:-]+\|[\s|:-]*$/gm, "")
    .replace(/\|/g, ", ")
    .replace(/[*_`>~]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
