<script setup>
import { ref, computed, nextTick } from "vue";
import Icono from "./Icono.vue";
import { useChat } from "../composables/useChat.js";

defineProps({ abierto: Boolean });
const emit = defineEmits(["cerrar", "elegido"]);

const { conversaciones, conversacionId, cargando, errorLista, cargarLista, abrir, nueva, borrar, renombrar } =
  useChat();

const busqueda = ref("");
const editando = ref(null); // id de la conversación que se está renombrando
const nuevoTitulo = ref("");
const confirmandoBorrar = ref(null);
const aviso = ref("");
const campoTitulo = ref(null);

const filtradas = computed(() => {
  const q = busqueda.value.trim().toLowerCase();
  return q ? conversaciones.value.filter((c) => c.titulo.toLowerCase().includes(q)) : conversaciones.value;
});

// Agrupa por fecha: Hoy, Ayer, Últimos 7 días, Este mes, Más antiguas.
const grupos = computed(() => {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const inicioHoy = hoy.getTime();
  const dia = 86_400_000;
  const orden = ["Hoy", "Ayer", "Últimos 7 días", "Últimos 30 días", "Más antiguas"];
  const mapa = new Map(orden.map((n) => [n, []]));
  for (const c of filtradas.value) {
    const t = c.actualizada;
    const grupo =
      t >= inicioHoy
        ? "Hoy"
        : t >= inicioHoy - dia
          ? "Ayer"
          : t >= inicioHoy - 7 * dia
            ? "Últimos 7 días"
            : t >= inicioHoy - 30 * dia
              ? "Últimos 30 días"
              : "Más antiguas";
    mapa.get(grupo).push(c);
  }
  return orden.filter((n) => mapa.get(n).length).map((n) => ({ nombre: n, items: mapa.get(n) }));
});

const formatoHora = new Intl.DateTimeFormat("es", { hour: "numeric", minute: "2-digit" });
const formatoFecha = new Intl.DateTimeFormat("es", { day: "numeric", month: "short" });
function cuando(t) {
  const fecha = new Date(t);
  const hoy = new Date();
  return fecha.toDateString() === hoy.toDateString() ? formatoHora.format(fecha) : formatoFecha.format(fecha);
}

function mostrarAviso(msg) {
  aviso.value = msg;
  setTimeout(() => (aviso.value = ""), 4000);
}

async function elegir(id) {
  if (editando.value) return;
  try {
    await abrir(id);
    emit("elegido");
  } catch (e) {
    mostrarAviso(e.message || "No se pudo abrir la conversación.");
  }
}

function empezarNueva() {
  nueva();
  emit("elegido");
}

async function empezarEdicion(c) {
  confirmandoBorrar.value = null;
  editando.value = c.id;
  nuevoTitulo.value = c.titulo;
  await nextTick();
  campoTitulo.value?.[0]?.select();
}

async function guardarTitulo() {
  const id = editando.value;
  if (!id) return;
  editando.value = null;
  const original = conversaciones.value.find((c) => c.id === id)?.titulo;
  if (!nuevoTitulo.value.trim() || nuevoTitulo.value.trim() === original) return;
  try {
    await renombrar(id, nuevoTitulo.value);
  } catch (e) {
    mostrarAviso(e.message || "No se pudo cambiar el nombre.");
  }
}

async function confirmarBorrado(id) {
  confirmandoBorrar.value = null;
  try {
    await borrar(id);
  } catch (e) {
    mostrarAviso(e.message || "No se pudo borrar.");
  }
}
</script>

<template>
  <div class="velo" :class="{ visible: abierto }" @click="emit('cerrar')" aria-hidden="true"></div>
  <aside class="historial" :class="{ abierto }" aria-label="Historial de conversaciones">
    <div class="cabeza">
      <h2>Tus conversaciones</h2>
      <button class="boton-icono cerrar" @click="emit('cerrar')" aria-label="Cerrar historial">
        <Icono nombre="cerrar" :tamano="18" />
      </button>
    </div>

    <button class="nueva" @click="empezarNueva" :disabled="cargando && !conversacionId">
      <Icono nombre="mas" :tamano="18" /> Nueva conversación
    </button>

    <label class="buscar" v-if="conversaciones.length > 4">
      <Icono nombre="buscar" :tamano="16" />
      <span class="solo-lectores">Buscar conversación</span>
      <input v-model="busqueda" type="search" placeholder="Buscar…" />
    </label>

    <p v-if="aviso" class="aviso" role="alert">{{ aviso }}</p>

    <div class="lista">
      <p v-if="errorLista" class="vacio">
        {{ errorLista }}
        <button class="reintentar" @click="cargarLista">Reintentar</button>
      </p>
      <p v-else-if="!conversaciones.length" class="vacio">
        Aún no tienes conversaciones. Las que empieces se guardarán aquí. 💾
      </p>
      <p v-else-if="!filtradas.length" class="vacio">No encontré conversaciones con “{{ busqueda }}”.</p>

      <section v-for="g in grupos" :key="g.nombre">
        <h3>{{ g.nombre }}</h3>
        <ul>
          <li
            v-for="c in g.items"
            :key="c.id"
            :class="{ actual: c.id === conversacionId, editando: editando === c.id }"
          >
            <!-- Renombrar -->
            <form v-if="editando === c.id" class="editar" @submit.prevent="guardarTitulo">
              <input
                ref="campoTitulo"
                v-model="nuevoTitulo"
                maxlength="80"
                aria-label="Nuevo nombre"
                @blur="guardarTitulo"
                @keydown.esc="editando = null"
              />
            </form>

            <!-- Confirmar borrado -->
            <div v-else-if="confirmandoBorrar === c.id" class="confirmar">
              <span>¿Borrar?</span>
              <button class="no" @click="confirmandoBorrar = null">No</button>
              <button class="si" @click="confirmarBorrado(c.id)">Sí, borrar</button>
            </div>

            <template v-else>
              <button class="abrir" @click="elegir(c.id)" :aria-current="c.id === conversacionId ? 'true' : undefined">
                <span class="titulo">{{ c.titulo }}</span>
                <span class="meta">{{ cuando(c.actualizada) }} · {{ c.cantidad }} mensajes</span>
              </button>
              <div class="acciones">
                <button @click="empezarEdicion(c)" aria-label="Cambiar nombre" title="Cambiar nombre">
                  <Icono nombre="lapiz" :tamano="15" />
                </button>
                <button
                  @click="confirmandoBorrar = c.id; editando = null"
                  aria-label="Borrar conversación"
                  title="Borrar"
                >
                  <Icono nombre="basura" :tamano="15" />
                </button>
              </div>
            </template>
          </li>
        </ul>
      </section>
    </div>

    <p class="pie">💾 Guardadas en la base de datos del servidor</p>
  </aside>
</template>

<style scoped>
.historial {
  width: 290px;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 12px 12px;
  border-right: 1px solid var(--borde);
  background: var(--superficie);
  min-height: 0;
}

.cabeza { display: flex; align-items: center; justify-content: space-between; padding: 0 4px; }
.cabeza h2 { margin: 0; font-family: var(--titulo); font-size: 1.05rem; }
.cerrar { display: none; }

.nueva {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 11px;
  border-radius: 14px;
  border: 0;
  background: var(--verde);
  color: #fff;
  font-weight: 600;
  transition: background-color 0.15s ease;
}
.nueva:hover:not(:disabled) { background: var(--verde-claro); }
.nueva:disabled { opacity: 0.5; cursor: default; }

.buscar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid var(--borde);
  background: var(--fondo);
  color: var(--suave);
}
.buscar:focus-within { border-color: var(--verde); }
.buscar input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  padding: 9px 0;
  background: transparent;
  color: var(--texto);
  font: inherit;
  font-size: 0.9rem;
}

.aviso {
  margin: 0;
  padding: 8px 12px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--rojo) 12%, var(--superficie));
  color: var(--rojo);
  font-size: 0.85rem;
}

.lista { flex: 1; overflow-y: auto; margin: 0 -4px; padding: 0 4px; min-height: 0; }
.vacio { color: var(--suave); font-size: 0.9rem; text-align: center; padding: 24px 8px; margin: 0; }
.reintentar {
  display: block;
  margin: 10px auto 0;
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid var(--borde);
  background: var(--superficie);
}

h3 {
  margin: 14px 8px 4px;
  font-size: 0.72rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--suave);
}
ul { list-style: none; margin: 0; padding: 0; }

li {
  position: relative;
  display: flex;
  align-items: center;
  border-radius: 12px;
  transition: background-color 0.12s ease;
}
li:hover, li:focus-within { background: var(--superficie-2); }
li.actual { background: var(--verde-suave); }

.abrir {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  padding: 9px 10px;
  border: 0;
  background: transparent;
  text-align: left;
}
.titulo {
  width: 100%;
  font-size: 0.9rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.actual .titulo { font-weight: 600; }
.meta { font-size: 0.74rem; color: var(--suave); }

.acciones { display: flex; gap: 2px; padding-right: 6px; opacity: 0; transition: opacity 0.12s ease; }
li:hover .acciones, li:focus-within .acciones, li.actual .acciones { opacity: 1; }
.acciones button {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--suave);
}
.acciones button:hover { background: var(--superficie); color: var(--texto); }

.editar { flex: 1; padding: 5px; }
.editar input {
  width: 100%;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--verde);
  background: var(--superficie);
  color: var(--texto);
  font: inherit;
  font-size: 0.9rem;
  outline: none;
}

.confirmar {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 8px;
  font-size: 0.85rem;
}
.confirmar span { flex: 1; }
.confirmar button {
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--borde);
  background: var(--superficie);
  font-size: 0.8rem;
}
.confirmar .si { background: var(--rojo); border-color: var(--rojo); color: #fff; }

.pie { margin: 0; text-align: center; font-size: 0.72rem; color: var(--suave); }

.velo { display: none; }

/* En pantallas angostas el historial es un panel que se desliza */
@media (max-width: 1023px) {
  .historial {
    position: fixed;
    z-index: 20;
    inset: 0 auto 0 0;
    width: min(320px, 86vw);
    box-shadow: var(--sombra);
    transform: translateX(-102%);
    transition: transform 0.25s ease;
  }
  .historial.abierto { transform: none; }
  .cerrar { display: inline-grid; }
  .acciones { opacity: 1; }
  .velo {
    display: block;
    position: fixed;
    z-index: 19;
    inset: 0;
    background: rgba(0, 0, 0, 0.35);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.25s ease;
  }
  .velo.visible { opacity: 1; pointer-events: auto; }
}
</style>
