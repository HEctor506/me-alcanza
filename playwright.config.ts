import { defineConfig } from "@playwright/test";

const puerto = 4310;
const puertoSupabase = 4311;
// Pagos contra el Freemius falso de pruebas/e2e/supabase-falso.mjs. Valores inventados: no son de ninguna cuenta.
const freemius = {
  FREEMIUS_PRODUCT_ID: "1234",
  FREEMIUS_PLAN_ID: "5678",
  FREEMIUS_PUBLIC_KEY: "pk_solo_para_pruebas",
  FREEMIUS_SECRET_KEY: "sk_solo_para_pruebas_1234567890",
  FREEMIUS_API_TOKEN: "token_solo_para_pruebas",
  FREEMIUS_SANDBOX: "1",
  FREEMIUS_API_URL: `http://127.0.0.1:${puertoSupabase}/freemius/v1`,
  FREEMIUS_CHECKOUT_URL: `http://127.0.0.1:${puertoSupabase}/freemius/checkout`,
};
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
      // También hace de Freemius falso (pagos): necesita la misma clave para firmar los avisos.
      env: { FREEMIUS_SECRET_KEY: freemius.FREEMIUS_SECRET_KEY, FREEMIUS_API_TOKEN: freemius.FREEMIUS_API_TOKEN, FREEMIUS_APP: `http://localhost:${puerto}` },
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
        ...freemius,
      },
    },
  ],
});
