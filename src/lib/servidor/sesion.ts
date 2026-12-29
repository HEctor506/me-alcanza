import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { sitio } from "@/config/sitio";
import { clienteSupabase, SinAcceso } from "./supabase";

export type Usuario = { id: string; correo: string | null };

/** Quién tiene la sesión abierta, verificando el token (no basta con leer la cookie). Una vez por petición. */
export const usuarioActual = cache(async (): Promise<Usuario | null> => {
  let supabase;
  try {
    supabase = await clienteSupabase();
  } catch (e) {
    if (e instanceof SinAcceso) return null; // sin Supabase nadie tiene sesión: /entrar explica qué falta
    throw e;
  }
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  return c?.sub ? { id: c.sub, correo: typeof c.email === "string" ? c.email : null } : null;
});

/** Para páginas privadas: sin sesión, manda a entrar y vuelve aquí después. */
export async function exigirUsuario(volverA: string): Promise<Usuario> {
  const u = await usuarioActual();
  if (!u) redirect(`/entrar?siguiente=${encodeURIComponent(volverA)}`);
  return u;
}

const esquemaCuenta = z.object({
  nombre: z.string().nullable(),
  rol: z.enum(["usuario", "admin"]),
  plan: z.enum(["pro", "gratis"]),
  prueba_hasta: z.string(),
  privacidad: z.string().nullable(),
});
export type Cuenta = z.infer<typeof esquemaCuenta> & { aceptoPrivacidadVigente: boolean };

export const cuentaActual = cache(async (): Promise<Cuenta | null> => {
  const supabase = await clienteSupabase();
  const { data, error } = await supabase.rpc("mi_cuenta");
  if (error) throw new Error(`mi_cuenta falló: ${error.code ?? "sin código"}`);
  if (!data) return null;
  const cuenta = esquemaCuenta.parse(data);
  return { ...cuenta, aceptoPrivacidadVigente: cuenta.privacidad === sitio.privacidad.version };
});

/** Para el panel: además de la sesión, exige haber aceptado la versión vigente de la privacidad. */
export async function exigirCuentaLista(volverA: string): Promise<{ usuario: Usuario; cuenta: Cuenta }> {
  const usuario = await exigirUsuario(volverA);
  const cuenta = await cuentaActual();
  // Sin cuenta: el usuario se borró en otra pestaña o el disparador falló. Se vuelve a entrar.
  if (!cuenta) redirect("/auth/salir");
  if (!cuenta.aceptoPrivacidadVigente) redirect(`/bienvenida?siguiente=${encodeURIComponent(volverA)}`);
  return { usuario, cuenta };
}
