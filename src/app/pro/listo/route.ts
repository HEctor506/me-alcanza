import { NextResponse, type NextRequest } from "next/server";
import { configFreemius, regresoValido, sincronizarLicencia } from "@/lib/servidor/freemius";
import { registrarError } from "@/lib/servidor/peticion";
import { origenPeticion } from "@/lib/servidor/supabase";

/**
 * Regreso desde el pago (Freemius → Plans → Customization → "Redirect Checkout to a custom URL": https://TU-SITIO/pro/listo).
 * Si la firma es válida, pregunta a Freemius por la licencia y la guarda: la persona ve Pro sin esperar el webhook.
 * Si no, no pasa nada grave: el webhook lo hará. Nunca da Pro con lo que dice la dirección.
 */
export async function GET(req: NextRequest) {
  const origen = await origenPeticion();
  const ir = (estado: string) => {
    const r = NextResponse.redirect(new URL(`/cuenta?pago=${estado}`, origen), 303);
    r.headers.set("Cache-Control", "private, no-store");
    return r;
  };
  const c = configFreemius();
  const licencia = req.nextUrl.searchParams.get("license_id");
  if (!c || !licencia || !/^\d{1,18}$/.test(licencia)) return ir("pendiente");
  // Freemius firma la dirección pública tal como la abrió el navegador.
  const url = `${origen}${req.nextUrl.pathname}${new URL(req.url).search}`;
  if (!regresoValido(url, c.claveSecreta)) return ir("pendiente");
  try {
    return ir((await sincronizarLicencia(c, licencia)) === "ok" ? "listo" : "pendiente");
  } catch (e) {
    registrarError("pago-listo", e);
    return ir("pendiente");
  }
}
