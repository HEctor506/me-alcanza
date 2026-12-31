import type { NextConfig } from "next";
import { cabecerasSeguridad } from "./src/lib/seguridad/cabeceras";

const config: NextConfig = {
  poweredByHeader: false,
  // El Postgres embebido es solo para desarrollo: no se empaqueta en la publicación.
  serverExternalPackages: ["@electric-sql/pglite"],
  outputFileTracingExcludes: { "/*": ["./node_modules/@electric-sql/**", "./Referencia/**", "./.datos-locales/**"] },
  turbopack: { root: import.meta.dirname },
  // Cabeceras de seguridad en todas las respuestas. Las páginas dinámicas reciben además una CSP con nonce
  // desde el proxy (src/proxy.ts). Detalle en src/lib/seguridad/cabeceras.ts.
  async headers() {
    return [{ source: "/:path*", headers: cabecerasSeguridad() }];
  },
};
export default config;
