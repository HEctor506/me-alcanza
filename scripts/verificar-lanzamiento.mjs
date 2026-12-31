// Falla si queda algo sin resolver antes de publicar.
import { readFileSync } from "node:fs";
const sitio = readFileSync("src/config/sitio.ts", "utf8");
const faltan = [];
if (/responsable: null/.test(sitio)) faltan.push("Nombre completo del responsable (src/config/sitio.ts)");
if (/revisadaPorAbogado: false/.test(sitio)) faltan.push("Revisión legal de la política de privacidad (src/config/sitio.ts)");
for (const v of [
  "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "HUELLA_SECRETA", "NEXT_PUBLIC_SITE_URL",
  "FREEMIUS_PRODUCT_ID", "FREEMIUS_PLAN_ID", "FREEMIUS_PUBLIC_KEY", "FREEMIUS_SECRET_KEY", "FREEMIUS_API_TOKEN",
])
  if (!process.env[v]) faltan.push(`Variable de entorno ${v}`);
if (process.env.FREEMIUS_SANDBOX === "1") faltan.push("FREEMIUS_SANDBOX debe quedar vacía: con 1 se aceptan pagos de prueba");
if (process.env.FREEMIUS_API_URL || process.env.FREEMIUS_CHECKOUT_URL) faltan.push("FREEMIUS_API_URL y FREEMIUS_CHECKOUT_URL son solo para las pruebas: bórralas");
console.log(faltan.length ? "Falta antes de publicar:\n- " + faltan.join("\n- ") : "Listo para publicar.");
process.exit(faltan.length ? 1 : 0);
