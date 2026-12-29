import { NextResponse, type NextRequest } from "next/server";
import { siguienteSeguro } from "@/lib/acceso/rutas";
import { registrarError } from "@/lib/servidor/peticion";
import { clienteSupabase } from "@/lib/servidor/supabase";

/** Empieza "Continuar con Google". Supabase guarda en una cookie el verificador que exige el regreso. */
export async function GET(req: NextRequest) {
  const siguiente = siguienteSeguro(req.nextUrl.searchParams.get("siguiente"));
  const volver = new URL("/auth/callback", req.nextUrl.origin);
  volver.searchParams.set("siguiente", siguiente);
  try {
    const supabase = await clienteSupabase();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: volver.toString(), skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
    });
    if (error || !data.url) throw error ?? new Error("Supabase no devolvió la dirección de Google");
    return NextResponse.redirect(data.url);
  } catch (e) {
    registrarError("google", e);
    return NextResponse.redirect(new URL("/entrar?error=google", req.nextUrl.origin));
  }
}
