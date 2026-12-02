<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from "vue";
import Icono from "./Icono.vue";

// Ventana con el catálogo de razas y la ficha de cada una.
// - idInicial vacío: abre el catálogo.
// - idInicial con una raza: abre directo su ficha.
const props = defineProps({
  abierto: Boolean,
  idInicial: { type: String, default: "" },
});
const emit = defineEmits(["cerrar", "preguntar"]);

const ESPECIES = [
  { id: "", nombre: "Todas", emoji: "🌾" },
  { id: "vaca", nombre: "Vacas", emoji: "🐄" },
  { id: "caballo", nombre: "Caballos", emoji: "🐎" },
  { id: "cerdo", nombre: "Cerdos", emoji: "🐖" },
  { id: "cabra", nombre: "Cabras", emoji: "🐐" },
  { id: "oveja", nombre: "Ovejas", emoji: "🐑" },
  { id: "gallina", nombre: "Gallinas", emoji: "🐔" },
];

const razas = ref([]);
const nota = ref("");
const ficha = ref(null);
const cargando = ref(false);
const error = ref("");
const busqueda = ref("");
const especie = ref("");
const ventana = ref(null);
const vinoDelCatalogo = ref(false);

// ---- Pestaña "Documentos" (biblioteca) ----
const pestana = ref("razas"); // "razas" | "documentos"
const biblioteca = ref(null); // { indexando, carpeta, documentos }
const avisoBiblioteca = ref("");
let sondeo = null;

async function cargarBiblioteca() {
  try {
    biblioteca.value = await (await fetch("/api/biblioteca")).json();
  } catch {
    avisoBiblioteca.value = "No se pudo cargar la biblioteca.";
  }
  clearTimeout(sondeo);
  // Mientras se indexa, revisamos cada 3 segundos.
  if (props.abierto && pestana.value === "documentos" && biblioteca.value?.indexando) {
    sondeo = setTimeout(cargarBiblioteca, 3000);
  }
}

async function revisarCarpeta() {
  avisoBiblioteca.value = "";
  const res = await fetch("/api/biblioteca/sincronizar", { method: "POST" });
  if (!res.ok) {
    avisoBiblioteca.value = (await res.json()).error || "No se pudo revisar la carpeta.";
    return;
  }
  setTimeout(cargarBiblioteca, 600);
}

function cambiarPestana(p) {
  pestana.value = p;
  if (p === "documentos") cargarBiblioteca();
}

const ESTADOS = {
  listo: { texto: "Listo", clase: "ok" },
  indexando: { texto: "Leyendo…", clase: "trabajando" },
  pendiente: { texto: "En espera", clase: "trabajando" },
  error: { texto: "Error", clase: "mal" },
};

function sinTildes(t) {
  return t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

const filtradas = computed(() => {
  const q = sinTildes(busqueda.value.trim());
  return razas.value.filter(
    (r) =>
      (!especie.value || r.especie === especie.value) &&
      (!q || sinTildes(r.nombre).includes(q) || sinTildes(r.aptitud).includes(q)),
  );
});

async function cargarCatalogo() {
  if (razas.value.length) return;
  const datos = await (await fetch("/api/razas")).json();
  razas.value = datos.razas;
  nota.value = datos.nota;
}

async function abrirFicha(id, desdeCatalogo = false) {
  cargando.value = true;
  error.value = "";
  vinoDelCatalogo.value = desdeCatalogo;
  try {
    const res = await fetch(`/api/razas/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error((await res.json()).error || "No se encontró la ficha.");
    ficha.value = await res.json();
    await nextTick();
    ventana.value?.querySelector(".cuerpo")?.scrollTo(0, 0);
  } catch (e) {
    error.value = e instanceof TypeError ? "No hay conexión con el servidor." : e.message;
  } finally {
    cargando.value = false;
  }
}

function volverAlCatalogo() {
  ficha.value = null;
  error.value = "";
  cargarCatalogo().catch(() => (error.value = "No se pudo cargar el catálogo."));
}

function alPresionarTecla(e) {
  if (e.key === "Escape") emit("cerrar");
}

watch(
  () => props.abierto,
  async (abierto) => {
    if (abierto) {
      document.addEventListener("keydown", alPresionarTecla);
      ficha.value = null;
      error.value = "";
      if (props.idInicial) {
        await abrirFicha(props.idInicial);
      } else {
        cargando.value = true;
        try {
          await cargarCatalogo();
        } catch {
          error.value = "No se pudo cargar el catálogo.";
        } finally {
          cargando.value = false;
        }
      }
      await nextTick();
      ventana.value?.focus();
    } else {
      document.removeEventListener("keydown", alPresionarTecla);
      clearTimeout(sondeo);
    }
  },
);
onBeforeUnmount(() => {
  document.removeEventListener("keydown", alPresionarTecla);
  clearTimeout(sondeo);
});

function preguntarSobre() {
  emit("preguntar", `Quiero saber más sobre la raza ${ficha.value.nombre}: ¿qué cuidados necesita y es buena para mi finca?`);
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="abierto" class="fondo-modal" @click.self="emit('cerrar')">
        <div
          ref="ventana"
          class="ventana"
          role="dialog"
          aria-modal="true"
          :aria-label="ficha ? `Ficha de ${ficha.nombre}` : 'Fichas de razas'"
          tabindex="-1"
        >
          <!-- Cabecera -->
          <header class="cabeza">
            <button
              v-if="ficha && (vinoDelCatalogo || !idInicial)"
              class="boton-icono"
              @click="volverAlCatalogo"
              aria-label="Volver al catálogo"
            >
              <Icono nombre="atras" :tamano="18" />
            </button>
            <div class="titulo">
              <template v-if="ficha">
                <span class="emoji-grande" aria-hidden="true">{{ ficha.emoji }}</span>
                <div>
                  <h2>{{ ficha.nombre }}</h2>
                  <p>{{ ficha.aptitud }}</p>
                </div>
              </template>
              <template v-else>
                <span class="emoji-grande" aria-hidden="true">📚</span>
                <div>
                  <h2>Fuentes de la IA</h2>
                  <p>Lo que la IA consulta antes de responder</p>
                </div>
              </template>
            </div>
            <button class="boton-icono" @click="emit('cerrar')" aria-label="Cerrar">
              <Icono nombre="cerrar" :tamano="18" />
            </button>
          </header>

          <div class="cuerpo">
            <p v-if="error" class="error">{{ error }}</p>
            <div v-else-if="cargando" class="cargando" aria-label="Cargando">
              <span></span><span></span><span></span>
            </div>

            <!-- Ficha de una raza -->
            <article v-else-if="ficha" class="ficha">
              <div class="datos-rapidos">
                <div><span>Peso hembra</span><strong>{{ ficha.peso_hembra }}</strong></div>
                <div><span>Peso macho</span><strong>{{ ficha.peso_macho }}</strong></div>
                <div><span>Origen</span><strong>{{ ficha.origen }}</strong></div>
                <div><span>Temperamento</span><strong>{{ ficha.temperamento }}</strong></div>
              </div>

              <section class="colombia">
                <h3>📍 En Colombia</h3>
                <p>{{ ficha.colombia }}</p>
              </section>

              <section>
                <h3>🌡️ Clima</h3>
                <p>{{ ficha.clima }}</p>
              </section>
              <section>
                <h3>📈 Producción</h3>
                <p>{{ ficha.produccion }}</p>
              </section>
              <section>
                <h3>🌿 Alimentación</h3>
                <p>{{ ficha.alimentacion }}</p>
              </section>
              <section>
                <h3>🩺 Salud: problemas típicos</h3>
                <ul><li v-for="s in ficha.salud" :key="s">{{ s }}</li></ul>
              </section>
              <section>
                <h3>🛠️ Manejo recomendado</h3>
                <ul><li v-for="m in ficha.manejo" :key="m">{{ m }}</li></ul>
              </section>

              <div class="dos-columnas">
                <section class="pro">
                  <h3>👍 Ventajas</h3>
                  <ul><li v-for="v in ficha.ventajas" :key="v">{{ v }}</li></ul>
                </section>
                <section class="contra">
                  <h3>👎 Desventajas</h3>
                  <ul><li v-for="d in ficha.desventajas" :key="d">{{ d }}</li></ul>
                </section>
              </div>

              <section class="ideal">
                <h3>✅ Ideal para</h3>
                <p>{{ ficha.ideal_para }}</p>
              </section>

              <button class="preguntar" @click="preguntarSobre">
                Preguntarle a la IA sobre esta raza
              </button>

              <p class="nota">{{ ficha.nota }}</p>
            </article>

            <template v-else>
            <div class="pestanas" role="tablist" aria-label="Tipo de fuente">
              <button role="tab" :aria-selected="pestana === 'razas'" :class="{ activa: pestana === 'razas' }" @click="cambiarPestana('razas')">
                🐄 Fichas de razas
              </button>
              <button role="tab" :aria-selected="pestana === 'documentos'" :class="{ activa: pestana === 'documentos' }" @click="cambiarPestana('documentos')">
                📄 Documentos
              </button>
            </div>

            <!-- Biblioteca de documentos -->
            <div v-if="pestana === 'documentos'" class="biblioteca">
              <p v-if="!biblioteca" class="vacio">Cargando…</p>
              <template v-else>
                <div class="explicacion">
                  <p>
                    La IA busca en estos documentos antes de responder y cita de dónde saca la información.
                    Para agregar documentos, copia archivos <strong>PDF, .txt o .md</strong> en la carpeta:
                  </p>
                  <code>{{ biblioteca.carpeta }}</code>
                  <p class="chico">
                    Se leen solos en unos segundos. Usa documentos confiables y que tengas permiso de usar
                    (ICA, Agrosavia, FAO, universidades…).
                  </p>
                  <button class="revisar" @click="revisarCarpeta" :disabled="biblioteca.indexando">
                    <Icono nombre="repetir" :tamano="15" />
                    {{ biblioteca.indexando ? "Leyendo documentos…" : "Revisar la carpeta ahora" }}
                  </button>
                  <p v-if="avisoBiblioteca" class="error-chico">{{ avisoBiblioteca }}</p>
                </div>

                <p v-if="!biblioteca.documentos.length" class="vacio">
                  📭 La biblioteca está vacía. Copia tus primeros documentos en la carpeta de arriba.
                </p>
                <ul v-else class="documentos">
                  <li v-for="d in biblioteca.documentos" :key="d.id">
                    <span class="icono-doc" aria-hidden="true">📄</span>
                    <div class="info">
                      <strong>{{ d.titulo }}</strong>
                      <small>
                        <template v-if="d.autor">{{ d.autor }} · </template>
                        <template v-if="d.anio">{{ d.anio }} · </template>
                        <template v-if="d.paginas && d.archivo.toLowerCase().endsWith('.pdf')">{{ d.paginas }} págs. · </template>
                        {{ d.fragmentos }} fragmentos
                      </small>
                      <small v-if="d.error" class="error-chico">{{ d.error }}</small>
                    </div>
                    <span class="estado" :class="ESTADOS[d.estado]?.clase">{{ ESTADOS[d.estado]?.texto ?? d.estado }}</span>
                    <a
                      v-if="d.estado === 'listo'"
                      class="abrir-doc"
                      :href="`/api/biblioteca/${d.id}/archivo`"
                      target="_blank"
                      rel="noopener"
                      :aria-label="`Abrir ${d.titulo}`"
                      title="Abrir"
                    >↗</a>
                  </li>
                </ul>
              </template>
            </div>

            <!-- Catálogo -->
            <div v-else class="catalogo">
              <label class="buscar">
                <Icono nombre="buscar" :tamano="16" />
                <span class="solo-lectores">Buscar raza</span>
                <input v-model="busqueda" type="search" placeholder="Buscar raza o aptitud (ej: leche)…" />
              </label>
              <div class="filtros" role="tablist" aria-label="Especies">
                <button
                  v-for="e in ESPECIES"
                  :key="e.id"
                  role="tab"
                  :aria-selected="especie === e.id"
                  :class="{ activo: especie === e.id }"
                  @click="especie = e.id"
                >
                  <span aria-hidden="true">{{ e.emoji }}</span> {{ e.nombre }}
                </button>
              </div>

              <p v-if="!filtradas.length" class="vacio">No encontré razas con “{{ busqueda }}”.</p>
              <ul class="lista">
                <li v-for="r in filtradas" :key="r.id">
                  <button @click="abrirFicha(r.id, true)">
                    <span class="emoji" aria-hidden="true">{{ r.emoji }}</span>
                    <span class="textos">
                      <strong>{{ r.nombre }}</strong>
                      <small>{{ r.aptitud }}</small>
                    </span>
                    <Icono nombre="atras" :tamano="16" class="flecha" />
                  </button>
                </li>
              </ul>
              <p class="nota">{{ nota }}</p>
            </div>
            </template>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.fondo-modal {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(10, 12, 8, 0.5);
  backdrop-filter: blur(3px);
}
.ventana {
  width: min(720px, 100%);
  max-height: min(88dvh, 900px);
  display: flex;
  flex-direction: column;
  border-radius: 22px;
  background: var(--fondo);
  border: 1px solid var(--borde);
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.35);
  overflow: hidden;
  outline: none;
}

.cabeza {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--borde);
  background: var(--superficie);
}
.titulo { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; }
.titulo h2 { margin: 0; font-family: var(--titulo); font-size: 1.3rem; line-height: 1.2; }
.titulo p { margin: 2px 0 0; color: var(--suave); font-size: 0.86rem; }
.emoji-grande {
  width: 48px;
  height: 48px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 14px;
  background: var(--trigo-suave);
  font-size: 1.6rem;
}

.cuerpo { overflow-y: auto; overflow-x: hidden; padding: 18px; min-width: 0; }
.error { color: var(--rojo); text-align: center; margin: 24px 0; }

.cargando { display: flex; justify-content: center; gap: 6px; padding: 40px 0; }
.cargando span {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--suave);
  animation: punto 1.2s infinite ease-in-out;
}
.cargando span:nth-child(2) { animation-delay: 0.15s; }
.cargando span:nth-child(3) { animation-delay: 0.3s; }
@keyframes punto {
  0%, 80%, 100% { opacity: 0.3; transform: translateY(0); }
  40% { opacity: 1; transform: translateY(-4px); }
}

/* Ficha */
.datos-rapidos {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 14px;
}
.datos-rapidos div {
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--superficie);
  border: 1px solid var(--borde);
}
.datos-rapidos span { display: block; font-size: 0.72rem; color: var(--suave); text-transform: uppercase; letter-spacing: 0.04em; }
.datos-rapidos strong { display: block; font-size: 0.92rem; font-weight: 600; margin-top: 2px; }

.ficha section { margin-bottom: 14px; }
.ficha h3 { margin: 0 0 4px; font-size: 0.98rem; font-family: var(--titulo); }
.ficha p { margin: 0; line-height: 1.55; }
.ficha ul { margin: 0; padding-left: 20px; }
.ficha li { margin: 3px 0; }
.ficha li::marker { color: var(--verde); }

.colombia {
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--trigo-suave);
}
.dos-columnas { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.pro, .contra { padding: 12px 14px; border-radius: 14px; border: 1px solid var(--borde); background: var(--superficie); }
.ideal { padding: 12px 14px; border-radius: 14px; background: var(--verde-suave); }

.preguntar {
  width: 100%;
  margin: 4px 0 12px;
  padding: 12px;
  border: 0;
  border-radius: 14px;
  background: var(--verde);
  color: #fff;
  font-weight: 600;
}
.preguntar:hover { background: var(--verde-claro); }

.nota { font-size: 0.76rem; color: var(--suave); line-height: 1.45; margin: 8px 0 0; }

/* Pestañas: razas / documentos */
.pestanas {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  margin-bottom: 14px;
  border-radius: 14px;
  background: var(--superficie-2);
}
.pestanas button {
  padding: 9px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  font-weight: 500;
  font-size: 0.9rem;
}
.pestanas button.activa { background: var(--superficie); box-shadow: var(--sombra-chica); }

/* Biblioteca */
.explicacion {
  padding: 14px;
  border-radius: 14px;
  background: var(--trigo-suave);
  margin-bottom: 14px;
  font-size: 0.9rem;
}
.explicacion p { margin: 0 0 8px; }
.explicacion code {
  display: block;
  padding: 8px 10px;
  margin-bottom: 8px;
  border-radius: 8px;
  background: var(--superficie);
  font-size: 0.8rem;
  overflow-wrap: anywhere;
}
.explicacion .chico { font-size: 0.8rem; color: var(--suave); }
.revisar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid var(--borde);
  background: var(--superficie);
  font-size: 0.85rem;
}
.revisar:disabled { opacity: 0.6; cursor: default; }
.error-chico { color: var(--rojo); font-size: 0.78rem; }

.documentos { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.documentos li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid var(--borde);
  background: var(--superficie);
  min-width: 0;
}
.icono-doc { font-size: 1.3rem; }
.info { flex: 1; min-width: 0; }
.info strong { display: block; font-size: 0.92rem; overflow-wrap: anywhere; }
.info small { display: block; color: var(--suave); font-size: 0.78rem; }
.estado {
  flex: none;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 600;
  background: var(--superficie-2);
}
.estado.ok { background: var(--verde-suave); color: var(--verde); }
.estado.trabajando { background: var(--trigo-suave); }
.estado.mal { background: color-mix(in srgb, var(--rojo) 15%, var(--superficie)); color: var(--rojo); }
.abrir-doc {
  flex: none;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  color: var(--texto);
  text-decoration: none;
}
.abrir-doc:hover { background: var(--superficie-2); }

/* Catálogo */
.buscar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 14px;
  border-radius: 14px;
  border: 1px solid var(--borde);
  background: var(--superficie);
  color: var(--suave);
}
.buscar:focus-within { border-color: var(--verde); }
.buscar input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  padding: 11px 0;
  background: transparent;
  color: var(--texto);
  font: inherit;
}
.filtros {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 12px 0 8px;
  scrollbar-width: none;
}
.filtros::-webkit-scrollbar { display: none; }
.filtros button {
  flex: none;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--borde);
  background: var(--superficie);
  font-size: 0.85rem;
}
.filtros button.activo { background: var(--verde); border-color: var(--verde); color: #fff; }

.lista {
  list-style: none;
  margin: 4px 0 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.lista li { min-width: 0; }
.lista button {
  width: 100%;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid var(--borde);
  background: var(--superficie);
  text-align: left;
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.lista button:hover { border-color: var(--verde); transform: translateY(-1px); }
.lista .emoji { font-size: 1.4rem; }
.textos { flex: 1; min-width: 0; }
.textos strong { display: block; font-size: 0.92rem; }
.textos small {
  display: block;
  color: var(--suave);
  font-size: 0.78rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.flecha { flex: none; color: var(--suave); transform: rotate(180deg); }
.vacio { color: var(--suave); text-align: center; margin: 20px 0; }

.modal-enter-active, .modal-leave-active { transition: opacity 0.2s ease; }
.modal-enter-active .ventana, .modal-leave-active .ventana { transition: transform 0.2s ease; }
.modal-enter-from, .modal-leave-to { opacity: 0; }
.modal-enter-from .ventana, .modal-leave-to .ventana { transform: translateY(12px) scale(0.98); }

@media (max-width: 600px) {
  .fondo-modal { padding: 0; place-items: end center; }
  .ventana { max-height: 92dvh; border-radius: 22px 22px 0 0; }
  .lista, .datos-rapidos, .dos-columnas { grid-template-columns: 1fr; }
  .cuerpo { padding: 14px; }
}
</style>
