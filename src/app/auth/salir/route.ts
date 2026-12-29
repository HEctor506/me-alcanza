import { NextResponse, type NextRequest } from "next/server";
import { clienteSupabase } from "@/lib/servidor/supabase";

/** Cierra una sesión que quedó sin cuenta (por ejemplo, si se eliminó desde otra pestaña). */
export async function GET(req: NextRequest) {
  try {
    await (await clienteSupabase()).auth.signOut({ scope: "local" });
  } catch {
    // Sin acceso configurado o sin sesión: no hay nada que cerrar.
  }
  return NextResponse.redirect(new URL("/entrar", req.nextUrl.origin));
}
