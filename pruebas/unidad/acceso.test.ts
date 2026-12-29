import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sitio } from "@/config/sitio";
import { detectarNavegadorIntegrado, enlaceAChrome } from "@/lib/acceso/navegador-integrado";
import { textoPrueba } from "@/lib/acceso/prueba";
import { esDeEntrada, esPrivada, siguienteSeguro } from "@/lib/acceso/rutas";
import { esquemaEnlace, esquemaRegistroCuenta } from "@/lib/validacion";

describe("a dónde volver después de entrar", () => {
  it.each([
    ["/cuenta", "/cuenta"],
    ["/panel?mes=2026-12", "/panel?mes=2026-12"],
    [undefined, "/panel"],
    ["", "/panel"],
    ["https://malo.com", "/panel"],
    ["//malo.com", "/panel"],
    ["/\\malo.com", "/panel"],
    ["\\\\malo.com", "/panel"],
    ["javascript:alert(1)", "/panel"],
    ["/entrar", "/panel"],
    ["/auth/callback?code=x", "/panel"],
    ["/%2F%2Fmalo.com", "/%2F%2Fmalo.com"], // sigue siendo una ruta de este sitio
  ])("%j → %j", (entrada, salida) => expect(siguienteSeguro(entrada)).toBe(salida));
});

describe("rutas", () => {
  it("distingue privadas y de entrada sin confundir prefijos", () => {
    expect([esPrivada("/panel"), esPrivada("/panel/gastos"), esPrivada("/cuenta"), esPrivada("/cuenta-eliminada"), esPrivada("/")]).toEqual([true, true, true, false, false]);
    expect([esDeEntrada("/entrar"), esDeEntrada("/registro"), esDeEntrada("/recuperar")]).toEqual([true, true, false]);
  });
});

describe("navegador de apps", () => {
  const UA = {
    tiktokAndroid: "Mozilla/5.0 (Linux; Android 13; SM-A135M Build/TP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0 Mobile Safari/537.36 trill_310503 BytedanceWebview/d8a21c6",
    tiktokIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_32.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store",
    instagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 309.0.0.0 (iPhone14,5; iOS 17_1)",
    facebook: "Mozilla/5.0 (Linux; Android 12; wv) AppleWebKit/537.36 Chrome/118 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/439.0.0.0;]",
    webviewAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120 Mobile Safari/537.36",
    chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
    safari: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1",
    escritorio: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  };
  it("detecta TikTok, Instagram, Facebook y WebViews", () => {
    expect(detectarNavegadorIntegrado(UA.tiktokAndroid)).toEqual({ app: "TikTok", android: true });
    expect(detectarNavegadorIntegrado(UA.tiktokIos)).toEqual({ app: "TikTok", android: false });
    expect(detectarNavegadorIntegrado(UA.instagram)).toEqual({ app: "Instagram", android: false });
    expect(detectarNavegadorIntegrado(UA.facebook)).toEqual({ app: "Facebook", android: true });
    expect(detectarNavegadorIntegrado(UA.webviewAndroid)).toEqual({ app: "otra app", android: true });
  });
  it("no molesta en Chrome, Safari ni en la computadora", () => {
    for (const ua of [UA.chromeAndroid, UA.safari, UA.escritorio, ""]) expect(detectarNavegadorIntegrado(ua)).toBeNull();
  });
  it("arma el enlace para abrir en Chrome", () => {
    expect(enlaceAChrome("https://mealcanza.app/entrar?siguiente=%2Fpanel")).toBe(
      "intent://mealcanza.app/entrar?siguiente=%2Fpanel#Intent;scheme=https;package=com.android.chrome;end",
    );
  });
});

describe("prueba de Pro", () => {
  const ahora = Date.parse("2026-12-28T15:00:00Z");
  it("cuenta los días que quedan y la fecha en Ecuador", () => {
    expect(textoPrueba("2027-01-11T15:00:00Z", ahora)).toEqual({ dias: 14, fecha: "11 de enero" });
    expect(textoPrueba("2026-12-28T15:00:01Z", ahora)).toEqual({ dias: 1, fecha: "28 de diciembre" });
    // 02:00 UTC del 1 de enero todavía es 31 de diciembre en Ecuador.
    expect(textoPrueba("2027-01-01T02:00:00Z", ahora)?.fecha).toBe("31 de diciembre");
  });
  it("vencida o inválida, no hay prueba", () => {
    expect(textoPrueba("2026-12-28T15:00:00Z", ahora)).toBeNull();
    expect(textoPrueba("no es fecha", ahora)).toBeNull();
  });
  it("la base y la app dan los mismos días de prueba", () => {
    const sql = readFileSync("supabase/migrations/20261228000200_fase2_cuentas.sql", "utf8");
    expect(sql).toContain(`now() + interval '${sitio.diasDePrueba} days'`);
  });
});

describe("validación del registro", () => {
  const ok = { nombre: " Ana ", correo: " Ana@Correo.com ", contrasena: "12345678", acepta: "si" };
  it("normaliza correo y nombre", () => {
    expect(esquemaRegistroCuenta.parse(ok)).toEqual({ nombre: "Ana", correo: "ana@correo.com", contrasena: "12345678", acepta: "si" });
  });
  it.each([
    ["contraseña corta", { contrasena: "1234567" }],
    ["contraseña de más de 72", { contrasena: "x".repeat(73) }],
    ["sin aceptar", { acepta: undefined }],
    ["correo roto", { correo: "ana@" }],
    ["nombre largo", { nombre: "x".repeat(61) }],
  ])("rechaza: %s", (_, cambio) => expect(esquemaRegistroCuenta.safeParse({ ...ok, ...cambio }).success).toBe(false));
  it("solo acepta enlaces con el formato de Supabase", () => {
    expect(esquemaEnlace.safeParse({ token_hash: "pkce_abc123def456", type: "recovery" }).success).toBe(true);
    expect(esquemaEnlace.safeParse({ token_hash: "abc'; drop", type: "recovery" }).success).toBe(false);
    expect(esquemaEnlace.safeParse({ token_hash: "abcdefgh123", type: "magiclink" }).success).toBe(false);
  });
});
