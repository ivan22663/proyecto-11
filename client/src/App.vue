<script setup>
import { ref } from "vue";
import Bienvenida from "./components/Bienvenida.vue";
import Chat from "./components/Chat.vue";

const enChat = ref(false);
</script>

<template>
  <Transition name="pantalla" mode="out-in">
    <KeepAlive>
      <Bienvenida v-if="!enChat" @abrir="enChat = true" />
      <Chat v-else @volver="enChat = false" />
    </KeepAlive>
  </Transition>
</template>

<style>
.pantalla-enter-active,
.pantalla-leave-active {
  transition: opacity 0.35s ease, transform 0.35s ease;
}
.pantalla-enter-from {
  opacity: 0;
  transform: translateY(12px);
}
.pantalla-leave-to {
  opacity: 0;
  transform: scale(0.98);
}
</style>
