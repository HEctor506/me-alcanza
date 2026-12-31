import { registrarError, responder } from "@/lib/servidor/peticion";
import {
  AVISOS_QUE_SINCRONIZAN, configFreemius, esquemaAviso, firmaWebhookValida, idDelAviso, licenciaDelAviso, sincronizarLicencia,
} from "@/lib/servidor/freemius";
import { clienteAdmin } from "@/lib/servidor/supabase";

const MAXIMO_BYTES = 512_000;

/**
 * Avisos de Freemius. Configurar en Freemius → producto → Integrations → Webhooks: https://TU-SITIO/api/freemius/webhook
 * 1. Revisa la firma sobre el cuerpo tal cual llegó (sin firma válida no se hace nada).
 * 2. Anota el aviso una sola vez (el mismo aviso repetido responde 200 sin repetir el trabajo).
 * 3. No usa el estado que trae el aviso: le pregunta a la API de Freemius por la licencia y guarda eso.
 * Si algo falla responde 500 para que Freemius lo vuelva a mandar.
 */
export async function POST(req: Request) {
  const c = configFreemius();
  if (!c) return responder(503, { error: "no_configurado" });
  if (Number(req.headers.get("content-length") ?? 0) > MAXIMO_BYTES) return responder(413, { error: "grande" });
  const cuerpo = await req.text();
  if (cuerpo.length > MAXIMO_BYTES) return responder(413, { error: "grande" });
  if (!firmaWebhookValida(cuerpo, req.headers.get("x-signature"), c.claveSecreta)) return responder(401, { error: "firma" });

  let json: unknown;
  try {
    json = JSON.parse(cuerpo);
  } catch {
    return responder(400, { error: "datos" });
  }
  const r = esquemaAviso.safeParse(json);
  if (!r.success) return responder(400, { error: "datos" });
  const aviso = r.data;
  const evento = idDelAviso(aviso, cuerpo);
  const licencia = licenciaDelAviso(aviso);

  const admin = clienteAdmin();
  const marcar = (estado: string) => admin.rpc("fs_marcar_evento", { p_id: evento, p_estado: estado });
  try {
    const nuevo = await admin.rpc("fs_registrar_evento", { p_id: evento, p_tipo: aviso.type, p_licencia: licencia });
    if (nuevo.error) throw new Error(`fs_registrar_evento: ${nuevo.error.code ?? "sin código"}`);
    if (nuevo.data === false) return responder(200, { ok: true, repetido: true });

    if (!AVISOS_QUE_SINCRONIZAN.has(aviso.type) || !licencia) {
      await marcar("ignorado");
      return responder(200, { ok: true, ignorado: true });
    }
    const resultado = await sincronizarLicencia(c, licencia);
    await marcar(resultado === "sin_usuario" ? "sin_usuario" : resultado === "ignorado" ? "ignorado" : "procesado");
    return responder(200, { ok: true, resultado });
  } catch (e) {
    registrarError("freemius-webhook", e);
    await marcar("error").then(() => undefined, () => undefined);
    return responder(500, { error: "servidor" });
  }
}
