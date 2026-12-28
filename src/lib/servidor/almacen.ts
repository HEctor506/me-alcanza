import "server-only";

export type Resultado = "ok" | "limite";

export type Almacen = {
  registrarCorreo(d: { correo: string; origen: string | null; version: string; huella: string }): Promise<Resultado>;
  registrarEvento(d: { nombre: string; origen: string | null; huella: string }): Promise<Resultado>;
};

export class SinAlmacen extends Error {
  constructor() {
    super("No hay base de datos configurada: faltan SUPABASE_URL y SUPABASE_SECRET_KEY");
  }
}

type Rpc = (funcion: "registrar_en_lista_espera" | "registrar_evento", argumentos: Record<string, string | null>) => Promise<unknown>;

const desdeRpc = (rpc: Rpc): Almacen => {
  const llamar = async (...a: Parameters<Rpc>): Promise<Resultado> => {
    const r = await rpc(...a);
    if (r !== "ok" && r !== "limite") throw new Error("Respuesta inesperada de la base de datos");
    return r;
  };
  return {
    registrarCorreo: (d) =>
      llamar("registrar_en_lista_espera", { p_correo: d.correo, p_origen: d.origen, p_version_privacidad: d.version, p_huella: d.huella }),
    registrarEvento: (d) => llamar("registrar_evento", { p_nombre: d.nombre, p_origen: d.origen, p_huella: d.huella }),
  };
};

export function almacenSupabase(url: string, clave: string): Almacen {
  return desdeRpc(async (funcion, argumentos) => {
    const r = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/rpc/${funcion}`, {
      method: "POST",
      headers: { apikey: clave, "Content-Type": "application/json" },
      body: JSON.stringify(argumentos),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    // El cuerpo del error puede repetir el correo: solo se conserva el código.
    if (!r.ok) throw new Error(`Supabase respondió ${r.status} en ${funcion}`);
    return r.json();
  });
}

const global_ = globalThis as typeof globalThis & { almacenLocal?: Promise<Almacen> };

/** Elige Supabase si está configurado; en local usa la misma migración SQL sobre un Postgres embebido. */
export async function obtenerAlmacen(): Promise<Almacen> {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, ALMACEN_LOCAL, NETLIFY } = process.env;
  if (SUPABASE_URL && SUPABASE_SECRET_KEY) return almacenSupabase(SUPABASE_URL, SUPABASE_SECRET_KEY);
  if (ALMACEN_LOCAL === "1" && !NETLIFY) {
    global_.almacenLocal ??= import("./almacen-local").then(async (m) => desdeRpc(await m.abrirLocal(process.env.ALMACEN_LOCAL_CARPETA || ".datos-locales/db")));
    return global_.almacenLocal;
  }
  throw new SinAlmacen();
}
