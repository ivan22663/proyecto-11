<script setup>
import { ref, computed, nextTick, onBeforeUnmount } from "vue";
import Icono from "./Icono.vue";
import { prepararImagen } from "../utils/imagen.js";

const props = defineProps({ cargando: Boolean });
const emit = defineEmits(["enviar", "detener"]);

const texto = ref("");
const imagen = ref(null); // { dataUrl, mimeType, data }
const procesandoFoto = ref(false);
const aviso = ref("");
const arrastrando = ref(false);
const area = ref(null);
const selectorFoto = ref(null);

const puedeEnviar = computed(
  () => !props.cargando && !procesandoFoto.value && (texto.value.trim() || imagen.value),
);

function ajustarAltura() {
  const el = area.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 200) + "px";
}

function mostrarAviso(msg) {
  aviso.value = msg;
  clearTimeout(mostrarAviso.t);
  mostrarAviso.t = setTimeout(() => (aviso.value = ""), 5000);
}

async function adjuntar(archivo) {
  if (!archivo) return;
  procesandoFoto.value = true;
  try {
    imagen.value = await prepararImagen(archivo);
    area.value?.focus();
  } catch (e) {
    mostrarAviso(e.message);
  } finally {
    procesandoFoto.value = false;
  }
}

function alElegirFoto(e) {
  adjuntar(e.target.files?.[0]);
  e.target.value = ""; // permite elegir la misma foto otra vez
}

function alPegar(e) {
  const archivo = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
  if (archivo) {
    e.preventDefault();
    adjuntar(archivo);
  }
}

function alSoltar(e) {
  arrastrando.value = false;
  const archivo = [...(e.dataTransfer?.files ?? [])].find((f) => f.type.startsWith("image/"));
  if (archivo) adjuntar(archivo);
  else if (e.dataTransfer?.files?.length) mostrarAviso("Solo puedes adjuntar fotos.");
}

function enviar() {
  if (props.cargando) {
    emit("detener");
    return;
  }
  if (!puedeEnviar.value) return;
  pararDictado();
  emit("enviar", { texto: texto.value, imagen: imagen.value });
  texto.value = "";
  imagen.value = null;
  nextTick(ajustarAltura);
}

function alPresionarTecla(e) {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    enviar();
  }
}

// ---- Dictado por voz (Chrome, Edge y Safari) ----
const Reconocimiento =
  typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
const soportaVoz = !!Reconocimiento;
const escuchando = ref(false);
let reconocedor = null;

function alternarDictado() {
  if (escuchando.value) {
    pararDictado();
    return;
  }
  reconocedor = new Reconocimiento();
  reconocedor.lang = navigator.language?.startsWith("es") ? navigator.language : "es-ES";
  reconocedor.interimResults = true;
  reconocedor.continuous = false;

  const base = texto.value.trim();
  reconocedor.onresult = (e) => {
    const dicho = [...e.results].map((r) => r[0].transcript).join("");
    texto.value = (base ? base + " " : "") + dicho;
    nextTick(ajustarAltura);
  };
  reconocedor.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      mostrarAviso("Permite el uso del micrófono en el navegador para dictar.");
    } else if (e.error === "no-speech") {
      mostrarAviso("No te escuché. Intenta de nuevo.");
    }
  };
  reconocedor.onend = () => {
    escuchando.value = false;
    area.value?.focus();
  };
  reconocedor.start();
  escuchando.value = true;
}

function pararDictado() {
  reconocedor?.stop();
  escuchando.value = false;
}

onBeforeUnmount(pararDictado);

defineExpose({
  enfocar: () => area.value?.focus(),
  abrirFoto: () => selectorFoto.value?.click(),
});
</script>

<template>
  <form
    class="caja"
    :class="{ arrastrando }"
    @submit.prevent="enviar"
    @dragover.prevent="arrastrando = true"
    @dragleave.self="arrastrando = false"
    @drop.prevent="alSoltar"
  >
    <Transition name="aviso">
      <p v-if="aviso" class="aviso" role="alert">{{ aviso }}</p>
    </Transition>

    <div v-if="imagen || procesandoFoto" class="adjunto">
      <div v-if="procesandoFoto" class="miniatura cargando-foto" aria-label="Preparando foto"></div>
      <template v-else>
        <img :src="imagen.dataUrl" alt="Foto adjunta" class="miniatura" />
        <button type="button" class="quitar" @click="imagen = null" aria-label="Quitar foto">
          <Icono nombre="cerrar" :tamano="14" />
        </button>
      </template>
    </div>

    <div class="fila">
      <input
        ref="selectorFoto"
        type="file"
        accept="image/*"
        class="solo-lectores"
        tabindex="-1"
        @change="alElegirFoto"
      />
      <button
        type="button"
        class="accion"
        @click="selectorFoto.click()"
        :disabled="cargando"
        aria-label="Adjuntar foto del animal"
        title="Adjuntar foto"
      >
        <Icono nombre="camara" />
      </button>

      <label class="solo-lectores" for="pregunta">Tu pregunta</label>
      <textarea
        id="pregunta"
        ref="area"
        v-model="texto"
        rows="1"
        maxlength="4000"
        :placeholder="imagen ? 'Pregunta algo (opcional)…' : 'Escribe tu pregunta…'"
        @input="ajustarAltura"
        @keydown="alPresionarTecla"
        @paste="alPegar"
      ></textarea>

      <button
        v-if="soportaVoz"
        type="button"
        class="accion"
        :class="{ grabando: escuchando }"
        @click="alternarDictado"
        :disabled="cargando"
        :aria-label="escuchando ? 'Dejar de dictar' : 'Dictar con la voz'"
        :title="escuchando ? 'Dejar de dictar' : 'Dictar con la voz'"
      >
        <Icono nombre="micro" />
      </button>

      <button
        class="enviar"
        :class="{ detener: cargando }"
        type="submit"
        :disabled="!cargando && !puedeEnviar"
        :aria-label="cargando ? 'Detener respuesta' : 'Enviar'"
        :title="cargando ? 'Detener' : 'Enviar'"
      >
        <Icono :nombre="cargando ? 'detener' : 'enviar'" />
      </button>
    </div>
    <p v-if="arrastrando" class="soltar" aria-hidden="true">Suelta la foto aquí 📷</p>
  </form>
</template>

<style scoped>
.caja {
  position: relative;
  max-width: 800px;
  margin: 0 auto;
  padding: 8px;
  border: 1px solid var(--borde);
  border-radius: 26px;
  background: var(--superficie);
  box-shadow: var(--sombra);
  transition: border-color 0.15s ease;
}
.caja:focus-within { border-color: var(--verde); }
.caja.arrastrando { border-color: var(--trigo); border-style: dashed; }

.fila { display: flex; align-items: flex-end; gap: 4px; }

textarea {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  resize: none;
  background: transparent;
  color: var(--texto);
  font: inherit;
  padding: 9px 6px;
  max-height: 200px;
}
textarea:focus-visible { outline: none; }

.accion {
  width: 42px;
  height: 42px;
  flex: none;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--suave);
  transition: background-color 0.15s ease, color 0.15s ease;
}
.accion:hover:not(:disabled) { background: var(--superficie-2); color: var(--texto); }
.accion:disabled { opacity: 0.4; cursor: default; }
.accion.grabando {
  color: #fff;
  background: var(--rojo);
  animation: latido 1.2s ease-in-out infinite;
}
@keyframes latido {
  0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--rojo) 50%, transparent); }
  50% { box-shadow: 0 0 0 8px transparent; }
}

.enviar {
  width: 42px;
  height: 42px;
  flex: none;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: var(--verde);
  color: #fff;
  transition: background-color 0.15s ease, transform 0.15s ease, opacity 0.15s ease;
}
.enviar:hover:not(:disabled) { background: var(--verde-claro); }
.enviar:active:not(:disabled) { transform: scale(0.94); }
.enviar:disabled { opacity: 0.35; cursor: default; }
.enviar.detener { background: var(--texto); color: var(--fondo); }

.adjunto { position: relative; display: inline-block; margin: 4px 6px 6px; }
.miniatura {
  display: block;
  width: 76px;
  height: 76px;
  object-fit: cover;
  border-radius: 14px;
  border: 1px solid var(--borde);
}
.cargando-foto {
  background: linear-gradient(90deg, var(--superficie-2), var(--borde), var(--superficie-2));
  background-size: 200% 100%;
  animation: brillo 1s linear infinite;
}
@keyframes brillo { to { background-position: -200% 0; } }
.quitar {
  position: absolute;
  top: -7px;
  right: -7px;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 2px solid var(--superficie);
  background: var(--texto);
  color: var(--fondo);
}

.aviso {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 10px);
  transform: translateX(-50%);
  margin: 0;
  padding: 8px 14px;
  border-radius: 12px;
  background: var(--texto);
  color: var(--fondo);
  font-size: 0.85rem;
  white-space: nowrap;
  max-width: calc(100vw - 32px);
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: var(--sombra);
}
.aviso-enter-active, .aviso-leave-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.aviso-enter-from, .aviso-leave-to { opacity: 0; transform: translate(-50%, 6px); }

.soltar {
  position: absolute;
  inset: 0;
  margin: 0;
  display: grid;
  place-items: center;
  border-radius: 26px;
  background: color-mix(in srgb, var(--trigo-suave) 92%, transparent);
  color: var(--texto);
  font-weight: 600;
  pointer-events: none;
}
</style>
