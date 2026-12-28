import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as evento } from "@/app/api/eventos/route";
import { POST as registro } from "@/app/api/lista-espera/route";

// Un servidor que se hace pasar por la API de Supabase, para probar el adaptador real sin tocar ninguna cuenta.
let servidor: Server;
let respuesta: { estado: number; cuerpo: unknown };
let recibido: { url?: string; apikey?: unknown; cuerpo: Record<string, string> }[];

beforeAll(async () => {
  servidor = createServer((req, res) => {
    let t = "";
    req.on("data", (d) => (t += d)).on("end", () => {
      recibido.push({ url: req.url, apikey: req.headers.apikey, cuerpo: JSON.parse(t) });
      res.writeHead(respuesta.estado, { "Content-Type": "application/json" }).end(JSON.stringify(respuesta.cuerpo));
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
});
afterAll(() => new Promise((ok) => servidor.close(ok)));
beforeEach(() => {
  recibido = [];
  respuesta = { estado: 200, cuerpo: "ok" };
  vi.stubEnv("SUPABASE_URL", `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/`);
  vi.stubEnv("SUPABASE_SECRET_KEY", "clave-de-prueba");
  vi.stubEnv("HUELLA_SECRETA", "x".repeat(32));
  vi.stubEnv("ALMACEN_LOCAL", "");
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const pedir = (cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
  new Request("https://sitio.test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", origin: "https://sitio.test", host: "sitio.test", "x-nf-client-connection-ip": "190.0.0.1", ...cabeceras },
    body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
  });
const valido = { correo: " Ana@Correo.com ", acepta: true, origen: "tiktok" };

describe("POST /api/lista-espera", () => {
  it("guarda el registro en Supabase sin enviar la IP", async () => {
    expect((await registro(pedir(valido))).status).toBe(200);
    expect(recibido).toHaveLength(1);
    expect(recibido[0]).toMatchObject({
      url: "/rest/v1/rpc/registrar_en_lista_espera", apikey: "clave-de-prueba",
      cuerpo: { p_correo: "ana@correo.com", p_origen: "tiktok", p_version_privacidad: expect.stringMatching(/./), p_huella: expect.stringMatching(/^[0-9a-f]{40}$/) },
    });
    expect(JSON.stringify(recibido)).not.toContain("190.0.0.1");
  });
  it.each([
    ["correo inválido", { ...valido, correo: "ana@" }], ["sin consentimiento", { ...valido, acepta: false }],
    ["cuerpo vacío", {}], ["JSON roto", "{"], ["demasiado grande", { ...valido, relleno: "x".repeat(3000) }],
  ])("rechaza: %s", async (_, cuerpo) => {
    expect((await registro(pedir(cuerpo))).status).toBe(400);
    expect(recibido).toHaveLength(0);
  });
  it("rechaza envíos desde otra web o sin JSON", async () => {
    expect((await registro(pedir(valido, { origin: "https://otra.test" }))).status).toBe(403);
    expect((await registro(pedir(valido, { "Content-Type": "text/plain" }))).status).toBe(400);
    expect(recibido).toHaveLength(0);
  });
  it("un robot que llena el campo trampa no guarda nada", async () => {
    expect((await registro(pedir({ ...valido, sitio_web: "spam" }))).status).toBe(200);
    expect(recibido).toHaveLength(0);
  });
  it("descarta un origen manipulado sin perder el registro", async () => {
    expect((await registro(pedir({ ...valido, origen: "<script>" }))).status).toBe(200);
    expect(recibido[0]!.cuerpo.p_origen).toBeNull();
  });
  it("avisa del límite de peticiones", async () => {
    respuesta = { estado: 200, cuerpo: "limite" };
    expect((await registro(pedir(valido))).status).toBe(429);
  });
  it("si Supabase falla responde 500 y no escribe el correo en los registros", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    respuesta = { estado: 500, cuerpo: { message: "falló con ana@correo.com" } };
    expect((await registro(pedir(valido))).status).toBe(500);
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toContain("ana@");
  });
  it("sin base de datos responde 503; nunca finge que guardó", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("SUPABASE_URL", "");
    expect((await registro(pedir(valido))).status).toBe(503);
    vi.stubEnv("ALMACEN_LOCAL", "1");
    vi.stubEnv("NETLIFY", "true");
    expect((await registro(pedir(valido))).status).toBe(503);
  });
});

describe("POST /api/eventos", () => {
  it("acepta solo eventos conocidos", async () => {
    expect((await evento(pedir({ nombre: "visita" }))).status).toBe(200);
    expect((await evento(pedir({ nombre: "lista_espera" }))).status).toBe(400);
    expect((await evento(pedir({ nombre: "otro" }))).status).toBe(400);
    expect(recibido).toHaveLength(1);
  });
});
