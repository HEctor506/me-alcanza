import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { registrarError } from "./peticion";
import { clienteAdmin } from "./supabase";

/**
 * Pagos con Freemius (fase 5). Todo pasa por el servidor: las claves nunca llegan al navegador.
 * Documentación que se siguió (31 dic 2026): freemius.com/help/documentation/saas/saas-integration/,
 * .../saas/events-webhooks/, .../checkout/integration/hosted-checkout/ y .../checkout/integration/testing/.
 * Variables: ver .env.example. Sin ellas no se muestra el botón de pago y el webhook responde 503.
 */
export type ConfigFreemius = {
  productoId: string;
  planId: string;
  clavePublica: string;
  claveSecreta: string;
  tokenApi: string;
  /** Acepta licencias de prueba (sandbox) y arma el pago en modo de prueba. Nunca en la publicación real. */
  sandbox: boolean;
  api: string;
  checkout: string;
};

const id = /^\d{1,18}$/;

export function configFreemius(): ConfigFreemius | null {
  const e = process.env;
  const c = {
    productoId: e.FREEMIUS_PRODUCT_ID?.trim() ?? "",
    planId: e.FREEMIUS_PLAN_ID?.trim() ?? "",
    clavePublica: e.FREEMIUS_PUBLIC_KEY?.trim() ?? "",
    claveSecreta: e.FREEMIUS_SECRET_KEY?.trim() ?? "",
    tokenApi: e.FREEMIUS_API_TOKEN?.trim() ?? "",
    sandbox: e.FREEMIUS_SANDBOX === "1",
    api: (e.FREEMIUS_API_URL?.trim() || "https://api.freemius.com/v1").replace(/\/+$/, ""),
    checkout: (e.FREEMIUS_CHECKOUT_URL?.trim() || "https://checkout.freemius.com").replace(/\/+$/, ""),
  };
  if (!id.test(c.productoId) || !id.test(c.planId) || !c.clavePublica || c.claveSecreta.length < 16 || !c.tokenApi) return null;
  return c;
}

// ---------- Firmas ----------

function igualesHex(a: string, b: string): boolean {
  if (!/^[0-9a-f]+$/i.test(a) || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

const hmac = (texto: string, clave: string) => createHmac("sha256", clave).update(texto).digest("hex");

/** Webhook: cabecera x-signature = HMAC-SHA256 (hex) del cuerpo tal cual llegó, con la clave secreta del producto. */
export function firmaWebhookValida(cuerpo: string, firma: string | null, claveSecreta: string): boolean {
  return Boolean(firma) && igualesHex(firma!.trim().toLowerCase(), hmac(cuerpo, claveSecreta));
}

/**
 * Regreso del pago: Freemius agrega `&signature=` al final de la dirección. Es el HMAC-SHA256 (hex) de la dirección
 * completa sin esa parte, con la clave secreta (así lo hace el ejemplo en PHP de la documentación; el texto dice
 * "SHA-256": confirmar con un pago de prueba, ver docs/configurar-servicios.md).
 */
export function regresoValido(url: string, claveSecreta: string): boolean {
  const i = url.lastIndexOf("&signature=");
  if (i < 0) return false;
  const firma = url.slice(i + "&signature=".length);
  return igualesHex(firma.toLowerCase(), hmac(url.slice(0, i), claveSecreta));
}

/** Pago de prueba: token = md5(fecha + producto + clave secreta + clave pública + "checkout"). */
export function parametrosSandbox(c: ConfigFreemius, ahora = Date.now()): { sandbox: string; s_ctx_ts: string } {
  const ts = String(Math.floor(ahora / 1000));
  const token = createHash("md5").update(`${ts}${c.productoId}${c.claveSecreta}${c.clavePublica}checkout`).digest("hex");
  return { sandbox: token, s_ctx_ts: ts };
}

// ---------- Pago ----------

export type Ciclo = "mensual" | "anual";

/** Página de pago de Freemius con el correo de la cuenta fijo: así el pago se une a esta cuenta. */
export function urlPago(c: ConfigFreemius, d: { ciclo: Ciclo; correo: string; volver: string; ahora?: number }): string {
  const u = new URL(`${c.checkout}/product/${c.productoId}/plan/${c.planId}/currency/usd/`);
  u.searchParams.set("billing_cycle", d.ciclo === "anual" ? "annual" : "monthly");
  u.searchParams.set("user_email", d.correo);
  u.searchParams.set("readonly_user", "true");
  u.searchParams.set("hide_licenses", "true");
  u.searchParams.set("cancel_url", d.volver);
  if (c.sandbox) for (const [k, v] of Object.entries(parametrosSandbox(c, d.ahora))) u.searchParams.set(k, v);
  return u.toString();
}

// ---------- API ----------

const textoId = z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(id));
const fecha = z.string().nullable().transform((t) => (t ? new Date(t.includes("T") ? t : `${t.replace(" ", "T")}Z`) : null))
  .refine((d) => d === null || !Number.isNaN(d.getTime()), "fecha inválida");

const esquemaLicencia = z.object({
  id: textoId,
  user_id: textoId.nullable(),
  plan_id: textoId,
  expiration: fecha.optional().default(null),
  is_cancelled: z.boolean().optional().default(false),
  environment: z.coerce.number().optional().default(0),
});
const esquemaSuscripcion = z.object({
  billing_cycle: z.coerce.number().nullable().optional(),
  canceled_at: z.string().nullable().optional(),
  next_payment: fecha.optional().default(null),
});
const esquemaUsuario = z.object({ id: textoId, email: z.string().max(254) });

async function api(c: ConfigFreemius, metodo: "GET" | "DELETE", ruta: string): Promise<unknown | null> {
  const r = await fetch(`${c.api}/products/${c.productoId}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${c.tokenApi}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Freemius respondió ${r.status} en ${metodo} ${ruta.replace(/\d+/g, ":id")}`);
  return r.status === 204 ? {} : r.json();
}

export type EstadoLicencia = {
  licencia: string;
  fsUsuario: string;
  correo: string;
  planId: string;
  esPro: boolean;
  ciclo: "mensual" | "anual" | "unico";
  vence: Date | null;
  licenciaCancelada: boolean;
  renovacionCancelada: boolean;
  proximoPago: Date | null;
  sandbox: boolean;
};

/** Estado real de una licencia, preguntado a Freemius. null si ya no existe o todavía no tiene dueño. */
export async function leerLicencia(c: ConfigFreemius, licencia: string): Promise<EstadoLicencia | null> {
  const datos = await api(c, "GET", `/licenses/${licencia}.json`);
  if (!datos) return null;
  const l = esquemaLicencia.parse(datos);
  if (!l.user_id) return null;
  const [s, u] = await Promise.all([api(c, "GET", `/licenses/${l.id}/subscription.json`), api(c, "GET", `/users/${l.user_id}.json`)]);
  if (!u) return null;
  const sub = s ? esquemaSuscripcion.parse(s) : null;
  const usuario = esquemaUsuario.parse(u);
  return {
    licencia: l.id,
    fsUsuario: usuario.id,
    correo: usuario.email,
    planId: l.plan_id,
    esPro: l.plan_id === c.planId,
    ciclo: sub?.billing_cycle === 1 ? "mensual" : sub?.billing_cycle === 12 ? "anual" : "unico",
    vence: l.expiration,
    licenciaCancelada: l.is_cancelled,
    renovacionCancelada: Boolean(sub && sub.canceled_at),
    proximoPago: sub?.next_payment ?? null,
    sandbox: l.environment === 1,
  };
}

/** Cancela la renovación automática. La licencia sigue vigente hasta que vence. */
export async function cancelarRenovacionEnFreemius(c: ConfigFreemius, licencia: string): Promise<void> {
  await api(c, "DELETE", `/licenses/${licencia}/subscription.json`);
}

export type Sincronizado = "ok" | "sin_usuario" | "ignorado" | "borrada";

/** Pide a Freemius el estado de la licencia y lo guarda en la base. Se puede repetir sin problema. */
export async function sincronizarLicencia(c: ConfigFreemius, licencia: string): Promise<Sincronizado> {
  const admin = clienteAdmin();
  const estado = await leerLicencia(c, licencia);
  if (!estado) {
    const { error } = await admin.rpc("fs_borrar_suscripcion", { p_licencia: licencia });
    if (error) throw new Error(`fs_borrar_suscripcion: ${error.code ?? "sin código"}`);
    return "borrada";
  }
  if (estado.sandbox && !c.sandbox) return "ignorado"; // un pago de prueba nunca da Pro en la publicación real
  const { data, error } = await admin.rpc("fs_guardar_suscripcion", {
    p_licencia: estado.licencia, p_fs_usuario: estado.fsUsuario, p_correo: estado.correo, p_plan: estado.planId,
    p_es_pro: estado.esPro, p_ciclo: estado.ciclo, p_vence: estado.vence?.toISOString() ?? null,
    p_licencia_cancelada: estado.licenciaCancelada, p_renovacion_cancelada: estado.renovacionCancelada,
    p_proximo_pago: estado.proximoPago?.toISOString() ?? null,
  });
  if (error) throw new Error(`fs_guardar_suscripcion: ${error.code ?? "sin código"}`);
  if (data !== "ok" && data !== "sin_usuario") throw new Error("fs_guardar_suscripcion: respuesta inesperada");
  if (data === "sin_usuario") registrarError("freemius", new Error(`licencia ${estado.licencia} sin cuenta con ese correo`));
  return data;
}

// ---------- Avisos (webhooks) ----------

/** Avisos que cambian el acceso. Freemius recomienda sincronizar con los de licencia; los demás se anotan e ignoran. */
export const AVISOS_QUE_SINCRONIZAN = new Set([
  "license.created", "license.activated", "license.updated", "license.extended", "license.shortened", "license.cancelled",
  "license.expired", "license.deleted", "license.deactivated", "license.plan.changed", "license.ownership.changed",
  "subscription.created", "subscription.cancelled", "subscription.renewal.failed.last", "payment.created", "payment.refund",
]);

const conLicencia = z.object({ license_id: textoId.optional() }).passthrough();
export const esquemaAviso = z.object({
  // Freemius usa números; se acepta cualquier id corto y seguro para no perder un aviso por el formato.
  id: z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)).optional(),
  type: z.string().min(1).max(80).regex(/^[a-z0-9_.]+$/),
  objects: z.object({
    license: z.object({ id: textoId }).passthrough().optional(),
    subscription: conLicencia.optional(),
    payment: conLicencia.optional(),
  }).passthrough().optional(),
  data: conLicencia.nullish(),
}).passthrough();
export type Aviso = z.infer<typeof esquemaAviso>;

export const licenciaDelAviso = (a: Aviso): string | null =>
  a.objects?.license?.id ?? a.data?.license_id ?? a.objects?.subscription?.license_id ?? a.objects?.payment?.license_id ?? null;

/** Id para no procesar dos veces el mismo aviso. Si Freemius no manda id, la huella del cuerpo. */
export const idDelAviso = (a: Aviso, cuerpo: string): string =>
  a.id ? `fs_${a.id}` : `sha_${createHash("sha256").update(cuerpo).digest("hex").slice(0, 60)}`;
