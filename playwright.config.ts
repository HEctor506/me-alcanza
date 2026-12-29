import { defineConfig } from "@playwright/test";

const puerto = 4310;
const puertoSupabase = 4311;
export default defineConfig({
  testDir: "pruebas/e2e",
  timeout: 20_000,
  workers: 4,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: `http://localhost:${puerto}`, channel: "chrome", locale: "es-EC", timezoneId: "America/Guayaquil" },
  // Prueba la versión de producción contra un Supabase falso con las migraciones reales (pruebas/e2e/supabase-falso.mjs).
  webServer: [
    {
      command: `node pruebas/e2e/supabase-falso.mjs ${puertoSupabase}`,
      url: `http://127.0.0.1:${puertoSupabase}/auth/v1/settings`,
      reuseExistingServer: false,
    },
    {
      command: `npx next start -p ${puerto}`,
      url: `http://localhost:${puerto}`,
      reuseExistingServer: false,
      env: {
        HUELLA_SECRETA: "solo-para-pruebas-".repeat(3),
        SUPABASE_URL: `http://127.0.0.1:${puertoSupabase}`,
        SUPABASE_PUBLISHABLE_KEY: "sb_publishable_de_pruebas",
        SUPABASE_SECRET_KEY: "sb_secret_de_pruebas",
        ALMACEN_LOCAL: "",
      },
    },
  ],
});
