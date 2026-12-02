import { ref, computed, watchEffect } from "vue";

// Tema elegido: "auto" (según el sistema), "claro" u "oscuro". Se recuerda en este navegador.
function leer() {
  try {
    return localStorage.getItem("compadre-tema") || "auto";
  } catch {
    return "auto";
  }
}

const tema = ref(leer());
const consulta = window.matchMedia?.("(prefers-color-scheme: dark)");
const sistemaOscuro = ref(consulta?.matches ?? false);
consulta?.addEventListener?.("change", (e) => (sistemaOscuro.value = e.matches));

const esOscuro = computed(() =>
  tema.value === "auto" ? sistemaOscuro.value : tema.value === "oscuro",
);

watchEffect(() => {
  const raiz = document.documentElement;
  if (tema.value === "auto") raiz.removeAttribute("data-theme");
  else raiz.setAttribute("data-theme", tema.value === "oscuro" ? "dark" : "light");
  try {
    localStorage.setItem("compadre-tema", tema.value);
  } catch {
    // Sin almacenamiento: el tema solo dura mientras la página esté abierta.
  }
});

export function useTema() {
  function alternar() {
    tema.value = esOscuro.value ? "claro" : "oscuro";
  }
  return { esOscuro, alternar };
}
