import { NextResponse, type NextRequest } from "next/server";
import { siguienteSeguro } from "@/lib/acceso/rutas";
import { registrarError } from "@/lib/servidor/peticion";
import { clienteSupabase } from "@/lib/servidor/supabase";

/** Regreso desde Google: cambia el código de un solo uso por la sesión. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const codigo = p.get("code");
  const fallo = (motivo: string) => NextResponse.redirect(new URL(`/entrar?error=${motivo}`, req.nextUrl.origin));

  // La persona canceló en la pantalla de Google.
  if (p.get("error") === "access_denied") return fallo("cancelado");
  if (!codigo) return fallo("google");
  try {
    const supabase = await clienteSupabase();
    const { error } = await supabase.auth.exchangeCodeForSession(codigo);
    if (error) throw error;
  } catch (e) {
    registrarError("callback", e);
    return fallo("google");
  }
  return NextResponse.redirect(new URL(siguienteSeguro(p.get("siguiente")), req.nextUrl.origin));
}
