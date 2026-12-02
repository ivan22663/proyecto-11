<script setup>
import { ref, computed, onBeforeUnmount, onDeactivated } from "vue";
import Icono from "./Icono.vue";
import { aHtml, aTextoPlano, numerosCitados } from "../utils/markdown.js";

const props = defineProps({
  mensaje: { type: Object, required: true },
  esUltimo: Boolean,
  cargando: Boolean,
});
const emit = defineEmits(["regenerar", "verFicha"]);

const EMOJI = { vaca: "🐄", caballo: "🐎", cerdo: "🐖", cabra: "🐐", oveja: "🐑", gallina: "🐔" };

const esIA = computed(() => props.mensaje.role === "assistant");
const escribiendo = computed(() => esIA.value && props.esUltimo && props.cargando);
const html = computed(() => aHtml(props.mensaje.content));

// Solo mostramos las fuentes que la IA citó en el texto.
const fuentesCitadas = computed(() => {
  const lista = props.mensaje.fuentes ?? [];
  if (!lista.length || props.mensaje.error) return [];
  const citados = numerosCitados(props.mensaje.content);
  return lista.filter((f) => citados.has(f.n));
});

function enlaceFuente(f) {
  return `/api/biblioteca/${f.documentoId}/archivo${f.pagina ? `#page=${f.pagina}` : ""}`;
}
const mostrarAcciones = computed(
  () => esIA.value && !escribiendo.value && !props.mensaje.error && props.mensaje.content.trim(),
);

// ---- Copiar ----
const copiado = ref(false);
async function copiar() {
  const texto = aTextoPlano(props.mensaje.content);
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    const area = document.createElement("textarea");
    area.value = texto;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  copiado.value = true;
  setTimeout(() => (copiado.value = false), 1800);
}

// ---- Leer en voz alta ----
const soportaLectura = typeof window !== "undefined" && "speechSynthesis" in window;
const hablando = ref(false);

function vozEnEspanol() {
  const voces = speechSynthesis.getVoices();
  return (
    voces.find((v) => v.lang === navigator.language && v.lang.startsWith("es")) ||
    voces.find((v) => /^es-(419|US|MX|CO)/.test(v.lang)) ||
    voces.find((v) => v.lang.startsWith("es"))
  );
}

function alternarLectura() {
  if (hablando.value) {
    callar();
    return;
  }
  speechSynthesis.cancel();
  const frase = new SpeechSynthesisUtterance(aTextoPlano(props.mensaje.content));
  const voz = vozEnEspanol();
  if (voz) frase.voice = voz;
  frase.lang = voz?.lang ?? "es-ES";
  frase.rate = 1.02;
  frase.onend = frase.onerror = () => (hablando.value = false);
  speechSynthesis.speak(frase);
  hablando.value = true;
}

function callar() {
  if (hablando.value) speechSynthesis.cancel();
  hablando.value = false;
}

onBeforeUnmount(callar);
onDeactivated(callar);
</script>

<template>
  <article class="fila" :class="mensaje.role">
    <div v-if="esIA" class="avatar" aria-hidden="true">🌾</div>

    <div class="columna">
      <span class="solo-lectores">{{ esIA ? "Compadre del Campo dijo:" : "Tú dijiste:" }}</span>

      <div class="burbuja" :class="{ error: mensaje.error }">
        <!-- Mensaje de la persona -->
        <template v-if="!esIA">
          <img v-if="mensaje.foto" :src="mensaje.foto" alt="Foto enviada" class="foto" />
          <p v-else-if="mensaje.tieneFoto" class="foto-guardada">📷 Foto enviada</p>
          <p v-if="mensaje.content" class="texto-usuario">{{ mensaje.content }}</p>
        </template>

        <!-- Error -->
        <template v-else-if="mensaje.error">
          <p class="texto-error">⚠️ {{ mensaje.content }}</p>
          <button v-if="esUltimo" type="button" class="reintentar" @click="emit('regenerar')">
            <Icono nombre="repetir" :tamano="16" /> Intentar de nuevo
          </button>
        </template>

        <!-- Respuesta de la IA -->
        <template v-else>
          <div v-if="mensaje.content" class="md" v-html="html"></div>
          <div v-else-if="escribiendo" class="escribiendo" aria-label="Escribiendo">
            <span></span><span></span><span></span>
          </div>
          <span v-if="escribiendo && mensaje.content" class="cursor" aria-hidden="true"></span>
          <p v-if="mensaje.detenido" class="detenido">
            {{ mensaje.content.trim() ? "Respuesta detenida." : "Detuviste la respuesta." }}
          </p>
        </template>
      </div>

      <div v-if="esIA && fuentesCitadas.length" class="fuentes">
        <span class="fuentes-titulo">📄 Fuentes</span>
        <ol>
          <li v-for="f in fuentesCitadas" :key="f.n">
            <span class="numero">{{ f.n }}</span>
            <a :href="enlaceFuente(f)" target="_blank" rel="noopener" :title="`Abrir ${f.titulo}`">
              {{ f.titulo }}<template v-if="f.pagina">, pág. {{ f.pagina }}</template>
            </a>
          </li>
        </ol>
      </div>

      <div v-if="esIA && !mensaje.error && mensaje.fichas?.length && mensaje.content.trim()" class="fichas">
        <span class="fichas-etiqueta">Respuesta basada en la ficha de:</span>
        <button
          v-for="f in mensaje.fichas"
          :key="f.id"
          type="button"
          class="ficha-chip"
          @click="emit('verFicha', f.id)"
          :title="`Ver la ficha de ${f.nombre}`"
        >
          <span aria-hidden="true">{{ EMOJI[f.especie] ?? "📋" }}</span> {{ f.nombre }}
        </button>
      </div>

      <div v-if="mostrarAcciones" class="acciones">
        <button type="button" @click="copiar" :aria-label="copiado ? 'Copiado' : 'Copiar respuesta'">
          <Icono :nombre="copiado ? 'listo' : 'copiar'" :tamano="16" />
          <span>{{ copiado ? "Copiado" : "Copiar" }}</span>
        </button>
        <button
          v-if="soportaLectura"
          type="button"
          @click="alternarLectura"
          :aria-label="hablando ? 'Dejar de leer' : 'Leer en voz alta'"
        >
          <Icono :nombre="hablando ? 'silencio' : 'sonido'" :tamano="16" />
          <span>{{ hablando ? "Detener" : "Escuchar" }}</span>
        </button>
        <button
          v-if="esUltimo"
          type="button"
          @click="emit('regenerar')"
          :disabled="cargando"
          aria-label="Generar otra respuesta"
        >
          <Icono nombre="repetir" :tamano="16" />
          <span>Otra respuesta</span>
        </button>
      </div>
    </div>
  </article>
</template>

<style scoped>
.fila {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  animation: aparecer 0.25s ease both;
}
@keyframes aparecer {
  from { opacity: 0; transform: translateY(6px); }
}
.fila.user { justify-content: flex-end; }

.avatar {
  flex: none;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border-radius: 11px;
  background: var(--trigo-suave);
  font-size: 1.05rem;
}

.columna {
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-width: min(680px, 86%);
}
.user .columna { align-items: flex-end; }

.burbuja {
  padding: 12px 16px;
  border-radius: 20px;
  overflow-wrap: anywhere;
  min-width: 0;
}
.user .burbuja {
  background: var(--burbuja-usuario);
  color: var(--texto-usuario);
  border-bottom-right-radius: 6px;
}
.assistant .burbuja {
  background: var(--superficie);
  border: 1px solid var(--borde);
  border-top-left-radius: 6px;
  box-shadow: var(--sombra-chica);
}
.burbuja.error {
  border-color: color-mix(in srgb, var(--rojo) 50%, var(--borde));
  background: color-mix(in srgb, var(--rojo) 7%, var(--superficie));
}

.texto-usuario { margin: 0; white-space: pre-wrap; }
.foto {
  display: block;
  max-width: 100%;
  width: 260px;
  max-height: 300px;
  object-fit: cover;
  border-radius: 14px;
  margin: -2px -6px 8px;
}
.user .burbuja:has(.foto):not(:has(.texto-usuario)) { padding: 6px; }
.user .burbuja:has(.foto):not(:has(.texto-usuario)) .foto { margin: 0; }
.foto-guardada { margin: 0 0 4px; opacity: 0.85; font-size: 0.9rem; }

.texto-error { margin: 0; color: var(--rojo); }
.reintentar {
  margin-top: 10px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid var(--borde);
  background: var(--superficie);
  font-size: 0.88rem;
}
.reintentar:hover { background: var(--superficie-2); }

.detenido { margin: 8px 0 0; font-size: 0.82rem; color: var(--suave); font-style: italic; }

.fuentes {
  margin: 8px 0 0;
  padding: 10px 14px;
  border-radius: 14px;
  border: 1px solid var(--borde);
  background: var(--superficie);
  font-size: 0.84rem;
}
.fuentes-titulo { font-weight: 600; font-size: 0.8rem; color: var(--suave); }
.fuentes ol { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 4px; }
.fuentes li { display: flex; align-items: baseline; gap: 8px; }
.fuentes .numero {
  flex: none;
  min-width: 18px;
  height: 18px;
  display: inline-grid;
  place-items: center;
  border-radius: 6px;
  background: var(--verde);
  color: #fff;
  font-size: 0.7rem;
  font-weight: 700;
}
.fuentes a { color: var(--texto); text-decoration: underline; text-decoration-color: var(--borde); text-underline-offset: 3px; }
.fuentes a:hover { color: var(--verde); text-decoration-color: var(--verde); }

/* Números de cita dentro del texto: [1] */
.md :deep(.cita) {
  display: inline-grid;
  place-items: center;
  min-width: 16px;
  height: 16px;
  margin: 0 1px 0 2px;
  padding: 0 3px;
  border-radius: 5px;
  background: var(--verde);
  color: #fff;
  font-size: 0.66rem;
  font-weight: 700;
  line-height: 1;
  vertical-align: super;
}

.fichas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 8px 0 0 4px;
}
.fichas-etiqueta { font-size: 0.76rem; color: var(--suave); }
.ficha-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--verde) 35%, var(--borde));
  background: var(--verde-suave);
  color: var(--texto);
  font-size: 0.8rem;
  font-weight: 500;
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.ficha-chip:hover { border-color: var(--verde); transform: translateY(-1px); }

.acciones { display: flex; flex-wrap: wrap; gap: 2px; margin-top: 4px; margin-left: 4px; }
.acciones button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 9px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--suave);
  font-size: 0.8rem;
}
.acciones button:hover:not(:disabled) { background: var(--superficie-2); color: var(--texto); }
.acciones button:disabled { opacity: 0.4; cursor: default; }

/* Puntos animados mientras la IA empieza a responder */
.escribiendo { display: flex; gap: 5px; padding: 6px 2px; }
.escribiendo span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--suave);
  animation: punto 1.2s infinite ease-in-out;
}
.escribiendo span:nth-child(2) { animation-delay: 0.15s; }
.escribiendo span:nth-child(3) { animation-delay: 0.3s; }
@keyframes punto {
  0%, 80%, 100% { opacity: 0.3; transform: translateY(0); }
  40% { opacity: 1; transform: translateY(-4px); }
}
.cursor {
  display: inline-block;
  width: 8px;
  height: 1.1em;
  margin-left: 2px;
  vertical-align: text-bottom;
  border-radius: 2px;
  background: var(--verde);
  animation: parpadeo 0.9s steps(2) infinite;
}
@keyframes parpadeo { 50% { opacity: 0; } }

/* Formato (markdown) de las respuestas de la IA */
.md :deep(> :first-child) { margin-top: 0; }
.md :deep(> :last-child) { margin-bottom: 0; }
.md :deep(p) { margin: 0 0 10px; }
.md :deep(ul), .md :deep(ol) { margin: 6px 0 12px; padding-left: 22px; }
.md :deep(li) { margin: 4px 0; }
.md :deep(li::marker) { color: var(--verde); }
.md :deep(h1), .md :deep(h2), .md :deep(h3), .md :deep(h4) {
  font-family: var(--titulo);
  margin: 16px 0 6px;
  font-size: 1.1rem;
  line-height: 1.3;
}
.md :deep(strong) { color: var(--verde); font-weight: 600; }
.md :deep(a) { color: var(--verde); }
.md :deep(hr) { border: 0; border-top: 1px solid var(--borde); margin: 14px 0; }
.md :deep(table) {
  border-collapse: collapse;
  margin: 10px 0;
  font-size: 0.9rem;
  display: block;
  overflow-x: auto;
  max-width: 100%;
}
.md :deep(th), .md :deep(td) { border: 1px solid var(--borde); padding: 7px 10px; text-align: left; vertical-align: top; }
.md :deep(th) { background: var(--superficie-2); font-weight: 600; }
.md :deep(code) { background: var(--superficie-2); padding: 1px 5px; border-radius: 5px; font-size: 0.9em; }
.md :deep(blockquote) {
  margin: 10px 0;
  padding: 8px 12px;
  border-left: 3px solid var(--trigo);
  background: var(--trigo-suave);
  border-radius: 0 10px 10px 0;
}
.md :deep(blockquote p) { margin: 0; }
</style>
