import { sitio } from "@/config/sitio";
import { obtenerAlmacen, SinAlmacen } from "@/lib/servidor/almacen";
import { huella, leerCuerpo, mismoOrigen, registrarError, responder } from "@/lib/servidor/peticion";
import { esquemaRegistro } from "@/lib/validacion";

export async function POST(req: Request) {
  if (!mismoOrigen(req)) return responder(403, { error: "origen" });
  const datos = await leerCuerpo(req, esquemaRegistro);
  if (!datos) return responder(400, { error: "datos" });
  if (datos.sitio_web) return responder(200, { ok: true });

  try {
    const almacen = await obtenerAlmacen();
    const r = await almacen.registrarCorreo({
      correo: datos.correo, origen: datos.origen ?? null, version: sitio.privacidad.version, huella: huella(req),
    });
    return r === "limite" ? responder(429, { error: "limite" }) : responder(200, { ok: true });
  } catch (e) {
    registrarError("lista-espera", e);
    return responder(e instanceof SinAlmacen ? 503 : 500, { error: "servidor" });
  }
}
