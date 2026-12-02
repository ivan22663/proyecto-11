<script setup>
import { ref, computed, watch, nextTick, onActivated, onMounted } from "vue";
import Icono from "./Icono.vue";
import BotonTema from "./BotonTema.vue";
import Entrada from "./Entrada.vue";
import Mensaje from "./Mensaje.vue";
import Historial from "./Historial.vue";
import FichasRazas from "./FichasRazas.vue";
import { useChat } from "../composables/useChat.js";

defineEmits(["volver"]);

const { mensajes, cargando, abriendo, conversacionId, tituloActual, enviar, regenerar, detener, nueva } =
  useChat();

const lista = ref(null);
const entrada = ref(null);
const pegadoAbajo = ref(true);
const historialAbierto = ref(false);
const fichasAbiertas = ref(false);
const fichaInicial = ref("");

function abrirCatalogo() {
  fichaInicial.value = "";
  fichasAbiertas.value = true;
}
function verFicha(id) {
  fichaInicial.value = id;
  fichasAbiertas.value = true;
}
function preguntarDesdeFicha(texto) {
  fichasAbiertas.value = false;
  preguntar(texto);
}

const categorias = [
  {
    id: "vacas",
    emoji: "🐄",
    nombre: "Vacas",
    preguntas: [
      "Tengo una vaca Holstein que está dando poca leche, ¿qué puedo hacer?",
      "¿Qué plan de vacunación necesita un ternero Brahman?",
      "¿Cuánto pasto y sal mineralizada come una vaca Jersey al día?",
      "Mi vaca Normando está hinchada del lado izquierdo, ¿qué hago?",
    ],
  },
  {
    id: "caballos",
    emoji: "🐎",
    nombre: "Caballos",
    preguntas: [
      "¿Cuánto concentrado le doy a un caballo Criollo Colombiano de 10 años?",
      "¿Cada cuánto herro y desparasito a mi Cuarto de Milla?",
      "Mi caballo se revuelca y se mira la barriga, ¿es cólico?",
      "¿Un Paso Fino es buen caballo para un principiante?",
    ],
  },
  {
    id: "cerdos",
    emoji: "🐖",
    nombre: "Cerdos",
    preguntas: [
      "¿Qué raza de cerdo me conviene para engorde en clima caliente?",
      "¿Cómo alimento a un cerdo Landrace en cada etapa?",
      "¿Cuánto espacio necesita una cerda Duroc para parir?",
      "Mis lechones tienen diarrea, ¿qué hago?",
    ],
  },
  {
    id: "cabras",
    emoji: "🐐",
    nombre: "Cabras y ovejas",
    preguntas: [
      "¿Cuánta leche da una cabra Saanen y cómo mejorarla?",
      "¿La oveja Katahdin se adapta a tierra caliente?",
      "¿Cómo controlo los parásitos en mis cabras Boer?",
      "¿Cómo atiendo el parto de una oveja Dorper?",
    ],
  },
  {
    id: "gallinas",
    emoji: "🐔",
    nombre: "Gallinas",
    preguntas: [
      "Quiero empezar con gallinas ponedoras, ¿qué raza escojo?",
      "¿Cuántos huevos pone una Rhode Island Red?",
      "¿Cómo armo un gallinero para 20 gallinas?",
      "Mis gallinas dejaron de poner, ¿por qué?",
    ],
  },
  {
    id: "empezar",
    emoji: "🌱",
    nombre: "Quiero empezar",
    preguntas: [
      "Tengo 2 hectáreas en clima templado, ¿qué animales me convienen?",
      "¿Qué raza de vaca lechera es mejor para un pequeño productor?",
      "¿Cuánto cuesta mantener un caballo al mes?",
      "¿Qué necesito para empezar a criar cerdos en el patio?",
    ],
  },
];
const categoriaActiva = ref("vacas");
const preguntasActivas = computed(
  () => categorias.find((c) => c.id === categoriaActiva.value)?.preguntas ?? [],
);

function estaAbajo() {
  const el = lista.value;
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 120;
}

function alDesplazar() {
  pegadoAbajo.value = estaAbajo();
}

async function bajar(suave = false) {
  await nextTick();
  const el = lista.value;
  if (!el) return;
  el.scrollTo({ top: el.scrollHeight, behavior: suave ? "smooth" : "auto" });
  pegadoAbajo.value = true;
}

// Mientras llega la respuesta, la pantalla sigue el texto (si la persona no subió a leer).
watch(
  () => [mensajes.value.length, mensajes.value.at(-1)?.content],
  () => {
    if (pegadoAbajo.value) bajar();
  },
);

// Al abrir otra conversación del historial, se muestra desde el final.
watch(conversacionId, async (nuevaId, anterior) => {
  if (anterior === null && cargando.value) return; // se acaba de crear al enviar
  await nextTick();
  if (mensajes.value.length) bajar();
  else if (lista.value) lista.value.scrollTop = 0;
});

function alEnviar(datos) {
  enviar(datos);
  bajar(true);
}

function preguntar(texto) {
  enviar({ texto });
  bajar(true);
}

// En celular no enfocamos la caja solos, para que no salte el teclado.
const tieneMouse = window.matchMedia?.("(pointer: fine)").matches ?? true;

function empezarNueva() {
  nueva();
  if (lista.value) lista.value.scrollTop = 0;
  if (tieneMouse) entrada.value?.enfocar();
}

function alElegirDelHistorial() {
  historialAbierto.value = false;
  if (tieneMouse) entrada.value?.enfocar();
}

function alMostrar() {
  if (mensajes.value.length) bajar();
  else if (lista.value) lista.value.scrollTop = 0;
  if (tieneMouse) entrada.value?.enfocar();
}
onMounted(alMostrar);
onActivated(alMostrar);
</script>

<template>
  <div class="pantalla">
    <Historial :abierto="historialAbierto" @cerrar="historialAbierto = false" @elegido="alElegirDelHistorial" />

    <section class="chat">
      <header class="barra">
        <button class="boton-icono" @click="$emit('volver')" aria-label="Volver al inicio" title="Inicio">
          <Icono nombre="atras" :tamano="18" />
        </button>
        <button
          class="boton-icono solo-angosto"
          @click="historialAbierto = true"
          aria-label="Ver historial de conversaciones"
          title="Historial"
        >
          <Icono nombre="menu" :tamano="18" />
        </button>
        <div class="marca">
          <span class="logo" aria-hidden="true">🌾</span>
          <div>
            <strong>{{ tituloActual || "Compadre del Campo" }}</strong>
            <small>
              <span class="punto-verde" aria-hidden="true"></span>
              {{ conversacionId ? "Conversación guardada" : "Asistente para animales del campo" }}
            </small>
          </div>
        </div>
        <button class="razas" @click="abrirCatalogo" title="Fichas de razas y documentos" aria-label="Ver fuentes: fichas de razas y documentos">
          <Icono nombre="libro" :tamano="17" />
          <span>Fuentes</span>
        </button>
        <BotonTema />
        <button class="nueva" @click="empezarNueva" :disabled="!mensajes.length" title="Empezar una conversación nueva">
          <Icono nombre="mas" :tamano="16" />
          <span>Nueva</span>
        </button>
      </header>

      <div class="mensajes" ref="lista" @scroll.passive="alDesplazar" aria-live="polite" :aria-busy="abriendo">
        <div class="contenido" :class="{ abriendo }">
          <!-- Pantalla inicial del chat -->
          <div v-if="!mensajes.length && !abriendo" class="vacio">
            <div class="saludo" aria-hidden="true">🐄 🐎 🐖</div>
            <h2>¿En qué te ayudo hoy?</h2>
            <p>
              Cuéntame qué animal tienes o quieres tener y <strong>de qué raza es</strong>.
              Así te doy una respuesta hecha para esa raza.
            </p>

            <button class="tarjeta-foto" @click="entrada?.abrirFoto()">
              <span class="icono-foto"><Icono nombre="camara" :tamano="22" /></span>
              <span>
                <strong>¿No sabes la raza?</strong>
                Mándame una foto de tu animal y te digo qué raza parece y cómo lo veo.
              </span>
            </button>

            <div class="pestanas" role="tablist" aria-label="Temas de ejemplo">
              <button
                v-for="c in categorias"
                :key="c.id"
                role="tab"
                :aria-selected="categoriaActiva === c.id"
                :class="{ activa: categoriaActiva === c.id }"
                @click="categoriaActiva = c.id"
              >
                <span aria-hidden="true">{{ c.emoji }}</span> {{ c.nombre }}
              </button>
            </div>

            <div class="sugerencias" role="tabpanel">
              <button v-for="p in preguntasActivas" :key="p" @click="preguntar(p)">
                <span>{{ p }}</span>
                <Icono nombre="enviar" :tamano="16" class="flecha" />
              </button>
            </div>
          </div>

          <Mensaje
            v-for="(m, i) in mensajes"
            :key="m.id"
            :mensaje="m"
            :es-ultimo="i === mensajes.length - 1"
            :cargando="cargando"
            @regenerar="regenerar"
            @ver-ficha="verFicha"
          />
        </div>
      </div>

      <footer class="pie">
        <Transition name="flotar">
          <button
            v-if="!pegadoAbajo && mensajes.length"
            class="boton-icono ir-abajo"
            @click="bajar(true)"
            aria-label="Ir al final de la conversación"
          >
            <Icono nombre="abajo" :tamano="18" />
          </button>
        </Transition>
        <Entrada ref="entrada" :cargando="cargando" @enviar="alEnviar" @detener="detener" />
        <p class="aviso-legal">Orientación general. Ante una emergencia, llama a tu veterinario.</p>
      </footer>
    </section>

    <FichasRazas
      :abierto="fichasAbiertas"
      :id-inicial="fichaInicial"
      @cerrar="fichasAbiertas = false"
      @preguntar="preguntarDesdeFicha"
    />
  </div>
</template>

<style scoped>
.pantalla {
  height: 100%;
  height: 100dvh;
  display: flex;
}

.chat {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(900px 400px at 50% -200px, color-mix(in srgb, var(--trigo) 12%, transparent), transparent),
    var(--fondo);
}

/* Barra superior */
.barra {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--borde);
  background: color-mix(in srgb, var(--superficie) 82%, transparent);
  backdrop-filter: blur(10px);
}
.solo-angosto { display: none; }
.marca { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; }
.marca > div { min-width: 0; }
.marca strong {
  display: block;
  font-family: var(--titulo);
  font-size: 1.05rem;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.marca small {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--suave);
  font-size: 0.78rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.punto-verde {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  background: var(--verde-claro);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--verde-claro) 25%, transparent);
}
.logo {
  width: 40px;
  height: 40px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: var(--trigo-suave);
  font-size: 1.25rem;
}
.razas, .nueva {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 40px;
  padding: 0 14px;
  border: 1px solid var(--borde);
  border-radius: 999px;
  background: var(--superficie);
  font-size: 0.88rem;
  font-weight: 500;
}
.razas:hover, .nueva:hover:not(:disabled) { background: var(--superficie-2); }
.nueva:disabled { opacity: 0.45; cursor: default; }

/* Mensajes */
.mensajes { flex: 1; overflow-y: auto; overscroll-behavior: contain; }
.contenido {
  max-width: 820px;
  margin: 0 auto;
  padding: 24px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 18px;
  transition: opacity 0.15s ease;
}
.contenido.abriendo { opacity: 0.4; }

.vacio { text-align: center; padding: 4vh 0 8px; }
.saludo { font-size: 2.3rem; }
.vacio h2 {
  font-family: var(--titulo);
  font-size: clamp(1.7rem, 4.5vw, 2.3rem);
  margin: 8px 0 6px;
  letter-spacing: -0.01em;
}
.vacio > p { color: var(--suave); margin: 0 auto 20px; max-width: 480px; }
.vacio > p strong { color: var(--verde); }

.tarjeta-foto {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  max-width: 560px;
  margin: 0 auto 22px;
  padding: 14px 18px;
  text-align: left;
  border-radius: 18px;
  border: 1px dashed color-mix(in srgb, var(--trigo) 70%, var(--borde));
  background: var(--trigo-suave);
  font-size: 0.92rem;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.tarjeta-foto:hover { transform: translateY(-2px); box-shadow: var(--sombra); }
.tarjeta-foto strong { display: block; font-size: 0.98rem; }
.icono-foto {
  width: 46px;
  height: 46px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 14px;
  background: var(--superficie);
  color: var(--trigo);
}

.pestanas {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding: 2px 2px 10px;
  margin-bottom: 4px;
  scrollbar-width: none;
  justify-content: safe center;
}
.pestanas::-webkit-scrollbar { display: none; }
.pestanas button {
  flex: none;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid var(--borde);
  background: var(--superficie);
  font-size: 0.88rem;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
.pestanas button:hover { border-color: var(--verde); }
.pestanas button.activa { background: var(--verde); border-color: var(--verde); color: #fff; }

.sugerencias {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  text-align: left;
}
.sugerencias button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px solid var(--borde);
  background: var(--superficie);
  font-size: 0.92rem;
  text-align: left;
  box-shadow: var(--sombra-chica);
  transition: transform 0.15s ease, border-color 0.15s ease;
}
.sugerencias button:hover { transform: translateY(-2px); border-color: var(--verde); }
.sugerencias .flecha { flex: none; color: var(--suave); transform: rotate(90deg); }
.sugerencias button:hover .flecha { color: var(--verde); }

/* Caja de texto */
.pie { position: relative; padding: 6px 16px 12px; }
.ir-abajo {
  position: absolute;
  left: 50%;
  top: -52px;
  transform: translateX(-50%);
  box-shadow: var(--sombra);
}
.flotar-enter-active, .flotar-leave-active { transition: opacity 0.2s ease; }
.flotar-enter-from, .flotar-leave-to { opacity: 0; }
.aviso-legal { text-align: center; font-size: 0.74rem; color: var(--suave); margin: 8px 0 0; }

@media (max-width: 1023px) {
  .solo-angosto { display: inline-grid; }
}

@media (max-width: 600px) {
  .barra { padding: 8px 10px; gap: 6px; }
  .marca small { display: none; }
  .marca { gap: 8px; }
  .logo { display: none; }
  .marca strong { font-size: 1rem; }
  .nueva span, .razas span { display: none; }
  .nueva, .razas { width: 40px; padding: 0; justify-content: center; }
  .contenido { padding: 16px 12px 12px; }
  .pie { padding: 6px 10px 10px; }
  .pestanas { justify-content: flex-start; }
  .sugerencias { grid-template-columns: 1fr; }
}
</style>
