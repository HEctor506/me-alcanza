/** Rutas y configuración del acceso. Sin "server-only": también lo usa el proxy. */

/** Necesitan sesión. */
export const RUTAS_PRIVADAS = ["/panel", "/cuenta", "/admin", "/bienvenida", "/nueva-contrasena"] as const;
/** Con sesión abierta no tiene sentido verlas: se va directo al panel. */
export const RUTAS_DE_ENTRADA = ["/entrar", "/registro"] as const;

export const INICIO_CON_SESION = "/panel";

const empiezaCon = (ruta: string, base: string) => ruta === base || ruta.startsWith(base + "/");
export const esPrivada = (ruta: string) => RUTAS_PRIVADAS.some((b) => empiezaCon(ruta, b));
export const esDeEntrada = (ruta: string) => RUTAS_DE_ENTRADA.some((b) => empiezaCon(ruta, b));

/** URL y clave publicable de Supabase, o null si el acceso no está configurado. */
export function configAcceso(): { url: string; clave: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const clave = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  return url && clave ? { url, clave } : null;
}

/**
 * A dónde volver después de entrar. Solo acepta rutas de este sitio: así nadie puede usar
 * un enlace de "entrar" para mandar a la persona a otra web.
 */
export function siguienteSeguro(valor: unknown, porDefecto: string = INICIO_CON_SESION): string {
  if (typeof valor !== "string" || !valor.startsWith("/") || valor.startsWith("//") || valor.includes("\\")) return porDefecto;
  try {
    const url = new URL(valor, "http://sitio.local");
    if (url.origin !== "http://sitio.local") return porDefecto;
    const ruta = url.pathname + url.search;
    // Volver a la pantalla de entrar después de entrar sería un ciclo.
    return esDeEntrada(url.pathname) || url.pathname.startsWith("/auth/") ? porDefecto : ruta;
  } catch {
    return porDefecto;
  }
}
