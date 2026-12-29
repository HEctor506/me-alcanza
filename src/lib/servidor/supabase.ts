import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { configAcceso } from "@/lib/acceso/rutas";

export class SinAcceso extends Error {
  constructor() {
    super("El acceso no está configurado: faltan SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY");
  }
}

/**
 * Cliente con la sesión de la persona (cookies). Respeta RLS: solo ve lo suyo.
 * En un Server Component no se pueden escribir cookies; el proxy ya renovó la sesión antes.
 */
export async function clienteSupabase() {
  const almacen = await cookies(); // antes de todo: marca la página como dinámica aunque falte la configuración
  const config = configAcceso();
  if (!config) throw new SinAcceso();
  return createServerClient(config.url, config.clave, {
    cookies: {
      getAll: () => almacen.getAll(),
      setAll(lista) {
        try {
          for (const { name, value, options } of lista) almacen.set(name, value, options);
        } catch {
          // Llamado desde un Server Component: lo ignora a propósito (ver arriba).
        }
      },
    },
  });
}

/** Cliente con la clave secreta: salta RLS. Solo para lo que la persona no puede hacer por sí misma. */
export function clienteAdmin() {
  const url = configAcceso()?.url;
  const clave = process.env.SUPABASE_SECRET_KEY;
  if (!url || !clave) throw new Error("Falta SUPABASE_SECRET_KEY");
  return createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Qué formas de entrar están activadas en Supabase. Se consulta cada 5 minutos como mucho. */
export async function proveedores(): Promise<{ google: boolean }> {
  const config = configAcceso();
  if (!config) return { google: false };
  try {
    const r = await fetch(`${config.url}/auth/v1/settings`, {
      headers: { apikey: config.clave },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5_000),
    });
    const datos = (await r.json()) as { external?: { google?: boolean } };
    return { google: Boolean(datos.external?.google) };
  } catch {
    return { google: false };
  }
}

/** La dirección de este sitio tal como la ve quien hace la petición (local, Netlify o una vista previa). */
export async function origenPeticion(): Promise<string> {
  const h = await headers();
  const origen = h.get("origin");
  if (origen && /^https?:\/\/[^/]+$/.test(origen)) return origen;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const protocolo = h.get("x-forwarded-proto") ?? (/^(localhost|127\.)/.test(host) ? "http" : "https");
  return `${protocolo}://${host}`;
}
