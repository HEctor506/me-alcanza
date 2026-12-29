import { connection } from "next/server";
import { configAcceso } from "@/lib/acceso/rutas";

/** Encabezado y tarjeta de las pantallas de acceso. Si falta configurar Supabase, lo dice en vez de mostrar formularios rotos. */
export async function Tarjeta({ titulo, bajada, children, pie }: { titulo: string; bajada?: React.ReactNode; children: React.ReactNode; pie?: React.ReactNode }) {
  // Siempre al momento de la visita: la configuración y la sesión no se congelan en el build.
  await connection();
  return (
    <>
      <h1 className="text-4xl sm:text-5xl">{titulo}</h1>
      {bajada && <p className="mt-3 text-lg text-suave">{bajada}</p>}
      <div className="mt-8 rounded-3xl bg-noche-2 p-5 sm:p-7">
        {configAcceso() ? children : (
          <div role="status">
            <p className="cifra text-xl text-sol">El acceso todavía no está configurado</p>
            <p className="mt-2 text-suave">Faltan las variables de Supabase en este sitio. Ver docs/configurar-servicios.md.</p>
          </div>
        )}
      </div>
      {pie && <div className="mt-6 text-suave">{pie}</div>}
    </>
  );
}

export const leerParametro = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
export type Parametros = Promise<Record<string, string | string[] | undefined>>;
