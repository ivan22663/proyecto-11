import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  root: "client",
  plugins: [vue()],
  build: { outDir: "../dist", emptyOutDir: true },
  server: {
    port: 5173,
    // En desarrollo, las llamadas a /api van al servidor de Express.
    proxy: { "/api": "http://localhost:3000" },
  },
});
