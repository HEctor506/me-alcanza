import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // "server-only" lanza un error fuera de Next; en las pruebas se reemplaza por un módulo vacío.
      "server-only": fileURLToPath(new URL("./pruebas/unidad/vacio.ts", import.meta.url)),
    },
  },
  test: { include: ["pruebas/unidad/**/*.test.ts"], testTimeout: 20_000, hookTimeout: 40_000 },
});
