import "server-only";
import { createHmac } from "node:crypto";
import type { z } from "zod";

const MAXIMO_BYTES = 2_000;

export const responder = (estado: number, cuerpo: object) =>
  Response.json(cuerpo, { status: estado, headers: { "Cache-Control": "no-store" } });

/** Rechaza envíos hechos desde otra web. */
export function mismoOrigen(req: Request): boolean {
  const origen = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origen || !host) return false;
  try {
    return new URL(origen).host === host;
  } catch {
    return false;
  }
}

export async function leerCuerpo<T extends z.ZodType>(req: Request, esquema: T): Promise<z.infer<T> | null> {
  if (!req.headers.get("content-type")?.startsWith("application/json")) return null;
  if (Number(req.headers.get("content-length") ?? 0) > MAXIMO_BYTES) return null;
  const texto = await req.text();
  if (texto.length > MAXIMO_BYTES) return null;
  try {
    return esquema.safeParse(JSON.parse(texto)).data ?? null;
  } catch {
    return null;
  }
}

/**
 * Identifica a quien pide sin guardar su IP: HMAC con un secreto del servidor.
 * En Netlify solo se confía en la cabecera que pone Netlify; las demás las puede inventar el cliente.
 */
export const huella = (req: Request): string => huellaDe(req.headers);

/** Lo mismo desde las cabeceras (en las Server Actions no hay Request: se usa headers()). */
export function huellaDe(cabeceras: Headers): string {
  return hmac(cabeceras.get("x-nf-client-connection-ip") ?? "sin-ip");
}

/** Huella de un correo, para limitar intentos por cuenta sin guardar el correo. */
export const huellaCorreo = (correo: string): string => hmac(`correo:${correo.trim().toLowerCase()}`);

function hmac(texto: string): string {
  const secreto = process.env.HUELLA_SECRETA;
  if (!secreto || secreto.length < 32) throw new Error("Falta HUELLA_SECRETA (mínimo 32 caracteres)");
  return createHmac("sha256", secreto).update(texto).digest("hex").slice(0, 40);
}

/** Registro de errores sin datos personales. En la fase de lanzamiento se conecta a Sentry aquí. */
export function registrarError(donde: string, error: unknown) {
  const mensaje = error instanceof Error ? `${error.name}: ${error.message}` : "Error desconocido";
  console.error(JSON.stringify({ nivel: "error", donde, mensaje: mensaje.replace(/[^\s@"]+@[^\s@"]+/g, "[correo]") }));
}
