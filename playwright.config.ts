import { defineConfig } from "@playwright/test";

const puerto = 3100;
export default defineConfig({
  testDir: "pruebas/e2e",
  timeout: 20_000,
  workers: 4,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: `http://localhost:${puerto}`, channel: "chrome", locale: "es-EC", timezoneId: "America/Guayaquil" },
  // Prueba la versión de producción, con una base local temporal.
  webServer: {
    command: `npx next start -p ${puerto}`,
    url: `http://localhost:${puerto}`,
    reuseExistingServer: false,
    env: { ALMACEN_LOCAL: "1", ALMACEN_LOCAL_CARPETA: `.datos-locales/e2e-${Date.now()}`, HUELLA_SECRETA: "solo-para-pruebas-".repeat(3), SUPABASE_URL: "", SUPABASE_SECRET_KEY: "" },
  },
});
