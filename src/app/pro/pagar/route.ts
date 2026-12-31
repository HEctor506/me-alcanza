import { NextResponse, type NextRequest } from "next/server";
import { configFreemius, urlPago } from "@/lib/servidor/freemius";
import { registrarError } from "@/lib/servidor/peticion";
import { clienteSupabase, origenPeticion } from "@/lib/servidor/supabase";

/** Lleva a la página de pago de Freemius con el correo de la cuenta. ?ciclo=mensual|anual */
export async function GET(req: NextRequest) {
  const ciclo = req.nextUrl.searchParams.get("ciclo") === "anual" ? "anual" : "mensual";
  const origen = await origenPeticion();
  const ir = (ruta: string) => NextResponse.redirect(new URL(ruta, origen), 303);
  const c = configFreemius();
  if (!c) return ir("/cuenta");
  try {
    // getUser y no el token: el correo tiene que ser el actual (pudo cambiarlo hace un momento).
    const { data } = await (await clienteSupabase()).auth.getUser();
    if (!data.user?.email) return ir(`/entrar?siguiente=${encodeURIComponent(`/pro/pagar?ciclo=${ciclo}`)}`);
    const r = NextResponse.redirect(urlPago(c, { ciclo, correo: data.user.email, volver: `${origen}/cuenta` }), 303);
    r.headers.set("Cache-Control", "private, no-store");
    r.headers.set("Referrer-Policy", "no-referrer");
    return r;
  } catch (e) {
    registrarError("pagar", e);
    return ir("/cuenta?pago=error");
  }
}
