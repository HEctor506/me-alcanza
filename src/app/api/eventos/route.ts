import { obtenerAlmacen } from "@/lib/servidor/almacen";
import { huella, leerCuerpo, mismoOrigen, registrarError, responder } from "@/lib/servidor/peticion";
import { esquemaEvento } from "@/lib/validacion";

export async function POST(req: Request) {
  if (!mismoOrigen(req)) return responder(403, { error: "origen" });
  const datos = await leerCuerpo(req, esquemaEvento);
  if (!datos) return responder(400, { error: "datos" });
  try {
    const almacen = await obtenerAlmacen();
    const r = await almacen.registrarEvento({ nombre: datos.nombre, origen: datos.origen ?? null, huella: huella(req) });
    return r === "limite" ? responder(429, { error: "limite" }) : responder(200, { ok: true });
  } catch (e) {
    registrarError("eventos", e);
    return responder(503, { error: "servidor" });
  }
}
