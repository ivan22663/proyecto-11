<script setup>
import { computed } from "vue";
import BotonTema from "./BotonTema.vue";
import { useChat } from "../composables/useChat.js";

defineEmits(["abrir"]);

const { mensajes } = useChat();
const hayConversacion = computed(() => mensajes.value.length > 0);

const animales = [
  { emoji: "🐄", nombre: "Vacas" },
  { emoji: "🐎", nombre: "Caballos" },
  { emoji: "🐖", nombre: "Cerdos" },
  { emoji: "🐐", nombre: "Cabras" },
  { emoji: "🐑", nombre: "Ovejas" },
  { emoji: "🐔", nombre: "Gallinas" },
];

const ventajas = [
  { emoji: "🧬", titulo: "Según la raza", texto: "No es lo mismo una Holstein que una Brahman. Te respondo para la tuya." },
  { emoji: "📷", titulo: "Manda una foto", texto: "¿No sabes la raza? Envía una foto y te digo qué parece." },
  { emoji: "🎙️", titulo: "Habla y escucha", texto: "Dicta tu pregunta con la voz y escucha la respuesta en voz alta." },
];

// Animales decorativos que flotan en el fondo.
const decoracion = [
  { e: "🐄", x: 8, y: 16, s: 2.6, d: 0 },
  { e: "🐎", x: 88, y: 12, s: 2.4, d: 1.2 },
  { e: "🐖", x: 7, y: 84, s: 2.2, d: 2.1 },
  { e: "🐔", x: 92, y: 82, s: 2, d: 0.6 },
  { e: "🌾", x: 52, y: 94, s: 1.8, d: 1.6 },
  { e: "🐑", x: 80, y: 44, s: 1.6, d: 2.6 },
  { e: "🐐", x: 18, y: 46, s: 1.6, d: 3.1 },
];
</script>

<template>
  <section class="bienvenida">
    <div class="fondo" aria-hidden="true">
      <span
        v-for="(a, i) in decoracion"
        :key="i"
        class="flotante"
        :style="{ left: a.x + '%', top: a.y + '%', fontSize: a.s + 'rem', animationDelay: a.d + 's' }"
      >{{ a.e }}</span>
    </div>

    <div class="arriba">
      <span class="marca"><span aria-hidden="true">🌾</span> Compadre del Campo</span>
      <BotonTema />
    </div>

    <div class="centro">
      <span class="insignia">✨ Asistente con inteligencia artificial · Gratis</span>
      <h1>Tu compadre experto en <em>animales del campo</em></h1>
      <p class="lema">
        Consejos para cuidar, alimentar y criar tus animales, <strong>según su raza</strong>.
        Para quien ya los tiene y para quien quiere empezar.
      </p>

      <button class="abrir" @click="$emit('abrir')">
        {{ hayConversacion ? "Continuar la conversación" : "Abrir el asistente" }}
        <span class="flecha" aria-hidden="true">→</span>
      </button>

      <ul class="especies" aria-label="Animales con los que te ayudo">
        <li v-for="a in animales" :key="a.nombre">
          <span aria-hidden="true">{{ a.emoji }}</span> {{ a.nombre }}
        </li>
      </ul>

      <div class="ventajas">
        <article v-for="v in ventajas" :key="v.titulo">
          <span class="emoji" aria-hidden="true">{{ v.emoji }}</span>
          <h2>{{ v.titulo }}</h2>
          <p>{{ v.texto }}</p>
        </article>
      </div>
    </div>

    <p class="pie">Orientación general · No reemplaza a tu veterinario</p>
  </section>
</template>

<style scoped>
.bienvenida {
  position: relative;
  min-height: 100%;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 16px 16px 48px;
  overflow: hidden;
  background:
    radial-gradient(1200px 600px at 50% -10%, color-mix(in srgb, var(--trigo) 28%, transparent), transparent 70%),
    radial-gradient(900px 500px at 50% 115%, color-mix(in srgb, var(--verde) 26%, transparent), transparent 70%),
    var(--fondo);
}

.fondo { position: absolute; inset: 0; pointer-events: none; }
.flotante {
  position: absolute;
  opacity: 0.2;
  transform: translate(-50%, -50%);
  animation: flotar 7s ease-in-out infinite;
  filter: saturate(0.8);
}
@keyframes flotar {
  0%, 100% { transform: translate(-50%, -50%) rotate(-4deg); }
  50% { transform: translate(-50%, calc(-50% - 14px)) rotate(4deg); }
}

.arriba {
  position: relative;
  width: 100%;
  max-width: 1100px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.marca { font-family: var(--titulo); font-weight: 700; font-size: 1.05rem; }

.centro {
  position: relative;
  flex: 1;
  max-width: 760px;
  width: 100%;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 24px 0;
}

.insignia {
  font-size: 0.85rem;
  font-weight: 500;
  padding: 6px 14px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--superficie) 80%, transparent);
  border: 1px solid var(--borde);
  color: var(--suave);
  backdrop-filter: blur(6px);
}

h1 {
  margin: 0;
  font-family: var(--titulo);
  font-weight: 700;
  font-size: clamp(2.2rem, 6.5vw, 4rem);
  line-height: 1.05;
  letter-spacing: -0.02em;
  text-wrap: balance;
}
h1 em {
  font-style: normal;
  color: var(--verde);
  background: linear-gradient(transparent 74%, color-mix(in srgb, var(--trigo) 30%, transparent) 74%, color-mix(in srgb, var(--trigo) 30%, transparent) 92%, transparent 92%);
}

.lema {
  margin: 0;
  font-size: clamp(1rem, 2.4vw, 1.15rem);
  color: var(--suave);
  max-width: 540px;
  text-wrap: pretty;
}
.lema strong { color: var(--verde); }

.abrir {
  margin-top: 8px;
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 18px 34px;
  font-size: 1.15rem;
  font-weight: 600;
  color: #fff;
  border: 0;
  border-radius: 999px;
  background: linear-gradient(135deg, var(--verde-claro), var(--verde));
  box-shadow: 0 14px 34px color-mix(in srgb, var(--verde) 40%, transparent);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
  animation: llamar 2.8s ease-in-out 1.2s infinite;
}
.abrir:hover {
  transform: translateY(-2px);
  box-shadow: 0 18px 40px color-mix(in srgb, var(--verde) 50%, transparent);
  animation: none;
}
.abrir:hover .flecha { transform: translateX(4px); }
.abrir:focus-visible { outline: 3px solid var(--trigo); outline-offset: 4px; }
.flecha { transition: transform 0.2s ease; }
@keyframes llamar {
  0%, 100% { box-shadow: 0 14px 34px color-mix(in srgb, var(--verde) 40%, transparent), 0 0 0 0 color-mix(in srgb, var(--verde-claro) 40%, transparent); }
  50% { box-shadow: 0 14px 34px color-mix(in srgb, var(--verde) 40%, transparent), 0 0 0 12px transparent; }
}

.especies {
  list-style: none;
  margin: 4px 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.especies li {
  font-size: 0.9rem;
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--superficie);
  border: 1px solid var(--borde);
}

.ventajas {
  margin-top: 18px;
  width: 100%;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  text-align: left;
}
.ventajas article {
  padding: 16px;
  border-radius: 18px;
  background: color-mix(in srgb, var(--superficie) 88%, transparent);
  border: 1px solid var(--borde);
  backdrop-filter: blur(6px);
}
.ventajas .emoji { font-size: 1.5rem; }
.ventajas h2 { margin: 6px 0 4px; font-size: 1rem; font-family: var(--titulo); }
.ventajas p { margin: 0; font-size: 0.88rem; color: var(--suave); line-height: 1.45; }

.pie {
  position: absolute;
  bottom: 14px;
  left: 0;
  right: 0;
  margin: 0;
  text-align: center;
  font-size: 0.8rem;
  color: var(--suave);
}

@media (max-width: 700px) {
  .ventajas { grid-template-columns: 1fr; }
  .ventajas article { display: grid; grid-template-columns: auto 1fr; column-gap: 12px; align-items: center; }
  .ventajas .emoji { grid-row: span 2; }
  .ventajas h2 { margin: 0; }
}
</style>
