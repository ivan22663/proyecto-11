<script setup>
import Icono from "./Icono.vue";
import { useTema } from "../composables/useTema.js";

const { esOscuro, alternar } = useTema();
</script>

<template>
  <button
    class="boton-icono"
    type="button"
    @click="alternar"
    :aria-label="esOscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
    :title="esOscuro ? 'Modo claro' : 'Modo oscuro'"
  >
    <Icono :nombre="esOscuro ? 'sol' : 'luna'" :tamano="18" />
  </button>
</template>
