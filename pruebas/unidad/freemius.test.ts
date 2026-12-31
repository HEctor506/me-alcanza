import { createHash, createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  configFreemius, esquemaAviso, firmaWebhookValida, idDelAviso, leerLicencia, licenciaDelAviso, parametrosSandbox, regresoValido, urlPago,
  type ConfigFreemius,
} from "@/lib/servidor/freemius";

const SECRETA = "sk_solo_para_pruebas_1234567890";
const base: ConfigFreemius = {
  productoId: "1234", planId: "5678", clavePublica: "pk_x", claveSecreta: SECRETA, tokenApi: "token_x", sandbox: false,
  api: "https://api.freemius.com/v1", checkout: "https://checkout.freemius.com",
};
const hmac = (t: string) => createHmac("sha256", SECRETA).update(t).digest("hex");

afterEach(() => vi.unstubAllEnvs());

describe("configuración", () => {
  it("sin todas las variables, los pagos quedan apagados", () => {
    vi.stubEnv("FREEMIUS_PRODUCT_ID", "1234");
    expect(configFreemius()).toBeNull();
    vi.stubEnv("FREEMIUS_PLAN_ID", "5678");
    vi.stubEnv("FREEMIUS_PUBLIC_KEY", "pk_x");
    vi.stubEnv("FREEMIUS_SECRET_KEY", SECRETA);
    vi.stubEnv("FREEMIUS_API_TOKEN", "token_x");
    expect(configFreemius()).toEqual(base);
    vi.stubEnv("FREEMIUS_PRODUCT_ID", "abc"); // los ids son números
    expect(configFreemius()).toBeNull();
  });
});

describe("firmas", () => {
  const cuerpo = '{"id":"1","type":"license.created","objects":{"license":{"id":"99"}}}';
  it("webhook: HMAC-SHA256 del cuerpo exacto con la clave secreta", () => {
    expect(firmaWebhookValida(cuerpo, hmac(cuerpo), SECRETA)).toBe(true);
    expect(firmaWebhookValida(cuerpo, hmac(cuerpo).toUpperCase(), SECRETA)).toBe(true);
    expect(firmaWebhookValida(cuerpo + " ", hmac(cuerpo), SECRETA)).toBe(false); // otro cuerpo
    expect(firmaWebhookValida(cuerpo, hmac(cuerpo).slice(2), SECRETA)).toBe(false);
    expect(firmaWebhookValida(cuerpo, "zz" + hmac(cuerpo).slice(2), SECRETA)).toBe(false);
    expect(firmaWebhookValida(cuerpo, null, SECRETA)).toBe(false);
    expect(firmaWebhookValida(cuerpo, createHmac("sha256", "otra").update(cuerpo).digest("hex"), SECRETA)).toBe(false);
  });
  it("regreso del pago: la firma va al final y cubre toda la dirección", () => {
    const url = "https://mealcanza.app/pro/listo?user_id=1&license_id=99&plan_id=5678&action=purchase";
    expect(regresoValido(`${url}&signature=${hmac(url)}`, SECRETA)).toBe(true);
    expect(regresoValido(`${url.replace("99", "98")}&signature=${hmac(url)}`, SECRETA)).toBe(false);
    expect(regresoValido(url, SECRETA)).toBe(false);
    expect(regresoValido(`${url}&signature=${hmac(url)}&extra=1`, SECRETA)).toBe(false);
  });
  it("sandbox: md5 de fecha + producto + clave secreta + clave pública + checkout", () => {
    const ahora = 1_798_700_000_000;
    const esperado = createHash("md5").update(`1798700000${"1234"}${SECRETA}pk_xcheckout`).digest("hex");
    expect(parametrosSandbox(base, ahora)).toEqual({ sandbox: esperado, s_ctx_ts: "1798700000" });
  });
});

describe("página de pago", () => {
  it("lleva el plan, el ciclo y el correo fijo; el modo de prueba solo si está activado", () => {
    const u = new URL(urlPago(base, { ciclo: "anual", correo: "ana+1@correo.com", volver: "https://mealcanza.app/cuenta" }));
    expect(u.origin + u.pathname).toBe("https://checkout.freemius.com/product/1234/plan/5678/currency/usd/");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      billing_cycle: "annual", user_email: "ana+1@correo.com", readonly_user: "true", hide_licenses: "true", cancel_url: "https://mealcanza.app/cuenta",
    });
    const m = new URL(urlPago({ ...base, sandbox: true }, { ciclo: "mensual", correo: "a@b.co", volver: "x" }));
    expect(m.searchParams.get("billing_cycle")).toBe("monthly");
    expect(m.searchParams.get("sandbox")).toMatch(/^[0-9a-f]{32}$/);
    expect(m.searchParams.get("s_ctx_ts")).toMatch(/^\d+$/);
  });
});

describe("avisos", () => {
  it("encuentra la licencia en license, data, subscription o payment", () => {
    const a = (o: object) => esquemaAviso.parse({ type: "x.y", ...o });
    expect(licenciaDelAviso(a({ objects: { license: { id: 7 } } }))).toBe("7");
    expect(licenciaDelAviso(a({ data: { license_id: "8" } }))).toBe("8");
    expect(licenciaDelAviso(a({ objects: { subscription: { license_id: 9 } } }))).toBe("9");
    expect(licenciaDelAviso(a({ objects: { payment: { license_id: "10" } } }))).toBe("10");
    expect(licenciaDelAviso(a({}))).toBeNull();
    expect(esquemaAviso.safeParse({ type: "license.created", objects: { license: { id: "1; drop" } } }).success).toBe(false);
    expect(esquemaAviso.safeParse({ type: "<script>" }).success).toBe(false);
  });
  it("id del aviso: el de Freemius o la huella del cuerpo", () => {
    expect(idDelAviso(esquemaAviso.parse({ id: 123, type: "a.b" }), "{}")).toBe("fs_123");
    expect(idDelAviso(esquemaAviso.parse({ type: "a.b" }), "{}")).toMatch(/^sha_[0-9a-f]{60}$/);
  });
});

describe("API de Freemius", () => {
  let servidor: Server;
  let respuestas: Record<string, [number, unknown]>;
  let autorizaciones: (string | undefined)[];
  let c: ConfigFreemius;
  beforeAll(async () => {
    servidor = createServer((req, res) => {
      autorizaciones.push(req.headers.authorization);
      const [estado, cuerpo] = respuestas[req.url ?? ""] ?? [404, { error: "no" }];
      res.writeHead(estado, { "Content-Type": "application/json" }).end(JSON.stringify(cuerpo));
    });
    await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
    c = { ...base, api: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1` };
  });
  afterAll(() => new Promise((ok) => servidor.close(ok)));
  const licencia = { id: "99", user_id: "501", plan_id: "5678", expiration: "2027-01-31 10:00:00", is_cancelled: false, environment: 0 };

  it("lee licencia, suscripción y usuario, y traduce fechas y ciclos", async () => {
    autorizaciones = [];
    respuestas = {
      "/v1/products/1234/licenses/99.json": [200, licencia],
      "/v1/products/1234/licenses/99/subscription.json": [200, { billing_cycle: 12, canceled_at: "2026-12-31 10:00:00", next_payment: null }],
      "/v1/products/1234/users/501.json": [200, { id: 501, email: "Ana@Correo.com" }],
    };
    expect(await leerLicencia(c, "99")).toEqual({
      licencia: "99", fsUsuario: "501", correo: "Ana@Correo.com", planId: "5678", esPro: true, ciclo: "anual",
      vence: new Date("2027-01-31T10:00:00Z"), licenciaCancelada: false, renovacionCancelada: true, proximoPago: null, sandbox: false,
    });
    expect(new Set(autorizaciones)).toEqual(new Set(["Bearer token_x"]));
  });
  it("pago único, otro plan y sandbox", async () => {
    respuestas = {
      "/v1/products/1234/licenses/99.json": [200, { ...licencia, plan_id: 1, expiration: null, environment: 1, is_cancelled: true }],
      "/v1/products/1234/users/501.json": [200, { id: "501", email: "a@b.co" }],
    };
    expect(await leerLicencia(c, "99")).toMatchObject({ ciclo: "unico", esPro: false, vence: null, sandbox: true, licenciaCancelada: true, renovacionCancelada: false });
  });
  it("si la licencia ya no existe devuelve null; si Freemius falla, lanza", async () => {
    respuestas = {};
    expect(await leerLicencia(c, "99")).toBeNull();
    respuestas = { "/v1/products/1234/licenses/99.json": [500, {}] };
    await expect(leerLicencia(c, "99")).rejects.toThrow(/500/);
  });
});
