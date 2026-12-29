// Falla si queda algo sin resolver antes de publicar.
import { readFileSync } from "node:fs";
const sitio = readFileSync("src/config/sitio.ts", "utf8");
const faltan = [];
if (/responsable: null/.test(sitio)) faltan.push("Nombre completo del responsable (src/config/sitio.ts)");
if (/revisadaPorAbogado: false/.test(sitio)) faltan.push("Revisión legal de la política de privacidad (src/config/sitio.ts)");
for (const v of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "HUELLA_SECRETA", "NEXT_PUBLIC_SITE_URL"])
  if (!process.env[v]) faltan.push(`Variable de entorno ${v}`);
console.log(faltan.length ? "Falta antes de publicar:\n- " + faltan.join("\n- ") : "Listo para publicar.");
process.exit(faltan.length ? 1 : 0);
