import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// Corre contra el Supabase falso (ver playwright.config.ts). Los correos se leen de él en vez de enviarse.
const SUPABASE = "http://127.0.0.1:4311";

test.beforeEach(async ({ page, context }, info) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/status of (4|5)\d\d|ERR_/.test(m.text()) && errores.push(m.text()));
  (page as unknown as { errores: string[] }).errores = errores;
  await context.setExtraHTTPHeaders({ "x-nf-client-connection-ip": `acceso-${info.testId}-${info.retry}` });
});
test.afterEach(({ page }) => expect((page as unknown as { errores: string[] }).errores).toEqual([]));

const correoNuevo = () => `cuenta-${Date.now()}-${Math.floor(Math.random() * 1e6)}@correo.com`;
const CONTRASENA = "una-clave-larga-1";

async function ultimoEnlace(request: APIRequestContext, correo: string, tipo: "signup" | "recovery") {
  let enlace: string | undefined;
  await expect.poll(async () => {
    const lista = (await (await request.get(`${SUPABASE}/_pruebas/correos?correo=${encodeURIComponent(correo)}`)).json()) as { tipo: string; enlace: string }[];
    enlace = lista.filter((c) => c.tipo === tipo).at(-1)?.enlace;
    return Boolean(enlace);
  }).toBe(true);
  return enlace!;
}

/** Registro completo con correo: formulario, correo de confirmación y botón de confirmar. */
async function crearCuenta(page: Page, request: APIRequestContext, correo = correoNuevo(), nombre = "Ana") {
  await page.goto("/registro");
  await page.getByLabel("Tu nombre (opcional)").fill(nombre);
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña", { exact: true }).fill(CONTRASENA);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Revisa tu correo")).toBeVisible();
  await page.goto(await ultimoEnlace(request, correo, "signup"));
  await page.getByRole("button", { name: "Confirmar mi correo" }).click();
  await expect(page).toHaveURL(/\/panel$/);
  return correo;
}

async function entrarCon(page: Page, correo: string, contrasena = CONTRASENA) {
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña", { exact: true }).fill(contrasena);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

test("registro con correo: valida, confirma y empieza con 14 días de Pro", async ({ page, request }) => {
  await page.goto("/registro");
  const boton = page.getByRole("button", { name: "Crear cuenta" });
  const alerta = page.locator("form [role=alert]");
  await page.getByLabel("Correo").fill("ana@");
  await boton.click();
  await expect(alerta).toContainText("Escribe un correo completo");
  await expect(page.getByLabel("Correo")).toHaveValue("ana@"); // no borra lo escrito
  const correo = correoNuevo();
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña", { exact: true }).fill("corta");
  await boton.click();
  await expect(alerta).toContainText("al menos 8 caracteres");
  await page.getByLabel("Contraseña", { exact: true }).fill(CONTRASENA);
  await boton.click();
  await expect(alerta).toContainText("Marca la casilla");

  await page.goto("/registro");
  await crearCuenta(page, request, correo, "Ana María");
  await page.getByRole("button", { name: "Tu cuenta" }).click();
  await expect(page.locator("#menu")).toContainText("Ana María");
  await expect(page.locator("#menu")).toContainText(/Plan: Pro de prueba, quedan 14 días/);
  await page.keyboard.press("Escape");

  // El enlace es de un solo uso.
  await page.goto(await ultimoEnlace(request, correo, "signup"));
  await page.getByRole("button", { name: "Confirmar mi correo" }).click();
  await expect(page.locator("form [role=alert]")).toContainText("venció o ya se usó");
});

test("entrar: errores claros, correo sin confirmar y vuelve a donde iba", async ({ page, request }) => {
  const correo = correoNuevo();
  await page.goto("/registro");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña", { exact: true }).fill(CONTRASENA);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Revisa tu correo")).toBeVisible();

  await page.goto("/cuenta");
  await expect(page).toHaveURL(/\/entrar\?siguiente=%2Fcuenta$/);
  await entrarCon(page, correo);
  await expect(page.getByText("Primero confirma tu correo")).toBeVisible();
  await page.getByRole("button", { name: "Enviar el enlace otra vez" }).click();
  await expect(page.getByText("Te enviamos otro enlace")).toBeVisible();

  await page.goto(await ultimoEnlace(request, correo, "signup"));
  await page.getByRole("button", { name: "Confirmar mi correo" }).click();
  await expect(page).toHaveURL(/\/panel$/);
  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
  await expect(page).toHaveURL("/");

  await page.goto("/cuenta");
  await entrarCon(page, correo, "otra-clave-mala");
  await expect(page.locator("form [role=alert]")).toContainText("Correo o contraseña incorrectos");
  await expect(page.getByLabel("Correo")).toHaveValue(correo);
  await entrarCon(page, correo);
  await expect(page).toHaveURL(/\/cuenta$/);
  await page.goto("/entrar");
  await expect(page).toHaveURL(/\/panel$/);
});

test("no redirige a otra web después de entrar", async ({ page, request }) => {
  const correo = await crearCuenta(page, request);
  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
  await page.goto("/entrar?siguiente=https://malo.com");
  await entrarCon(page, correo);
  await expect(page).toHaveURL(/localhost:4310\/panel$/);
});

test("Google: pide edad y privacidad la primera vez y luego entra directo", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByRole("link", { name: "Continuar con Google" }).click();
  // Cuatro redirecciones seguidas (app → "Google" → app → panel): con la máquina cargada pueden pasar de 5 s.
  await expect(page).toHaveURL(/\/(bienvenida|panel)/, { timeout: 15_000 });
  if (page.url().includes("/bienvenida")) {
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.locator("form [role=alert]")).toContainText("Marca la casilla");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Continuar" }).click();
  }
  await expect(page).toHaveURL(/\/panel$/);
  await page.getByRole("button", { name: "Tu cuenta" }).click();
  await expect(page.locator("#menu")).toContainText("Gabriela Google");
  await page.goto("/cuenta");
  await expect(page.getByText("Conectado con Google.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Crear contraseña" })).toBeVisible();
  await expect(page.getByLabel("Contraseña actual")).toHaveCount(0);
});

test("recuperar la contraseña con el enlace del correo", async ({ page, request }) => {
  const correo = await crearCuenta(page, request);
  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();

  await page.goto("/entrar");
  await page.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).click();
  await page.getByLabel("Correo de tu cuenta").fill(correo);
  await page.getByRole("button", { name: "Enviarme el enlace" }).click();
  await expect(page.getByText("te llegará un enlace")).toBeVisible();
  // Para un correo sin cuenta responde lo mismo: no revela quién está registrado.
  await page.goto("/recuperar");
  await page.getByLabel("Correo de tu cuenta").fill(correoNuevo());
  await page.getByRole("button", { name: "Enviarme el enlace" }).click();
  await expect(page.getByText("te llegará un enlace")).toBeVisible();

  await page.goto(await ultimoEnlace(request, correo, "recovery"));
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page).toHaveURL(/\/nueva-contrasena$/);
  await page.getByLabel("Contraseña nueva").fill("clave-nueva-123");
  await page.getByRole("button", { name: "Guardar y entrar" }).click();
  await expect(page).toHaveURL(/\/panel$/);

  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
  await page.goto("/entrar");
  await entrarCon(page, correo, "clave-nueva-123");
  await expect(page).toHaveURL(/\/panel$/);
});

test("mi cuenta: nombre, contraseña y eliminar la cuenta", async ({ page, request }) => {
  const correo = await crearCuenta(page, request);
  await page.goto("/cuenta");
  await expect(page.getByText(correo)).toBeVisible();

  await page.getByLabel("Nombre").fill("Ana Lucía");
  await page.getByRole("button", { name: "Guardar nombre" }).click();
  await expect(page.getByText("Nombre guardado.")).toBeVisible();
  await page.goto("/panel");
  await page.getByRole("button", { name: "Tu cuenta" }).click();
  await expect(page.locator("#menu")).toContainText("Ana Lucía");

  await page.goto("/cuenta");
  await page.getByLabel("Contraseña actual").fill("no-es-esta");
  await page.getByLabel("Contraseña nueva").fill("clave-nueva-456");
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(page.getByText("La contraseña actual no es correcta.")).toBeVisible();
  await page.getByLabel("Contraseña actual").fill(CONTRASENA);
  await page.getByLabel("Contraseña nueva").fill("clave-nueva-456");
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(page.getByText("Contraseña cambiada.")).toBeVisible();

  await page.getByRole("button", { name: "Eliminar mi cuenta para siempre" }).click();
  await expect(page.getByText("Escribe ELIMINAR para confirmar.")).toBeVisible();
  await page.getByLabel("Para confirmar, escribe ELIMINAR").fill("eliminar");
  await page.getByRole("button", { name: "Eliminar mi cuenta para siempre" }).click();
  await expect(page).toHaveURL(/\/cuenta-eliminada$/);

  await page.goto("/panel");
  await expect(page).toHaveURL(/\/entrar/);
  await entrarCon(page, correo, "clave-nueva-456");
  await expect(page.locator("form [role=alert]")).toContainText("Correo o contraseña incorrectos");
});

test("enlaces de correo incompletos o vencidos", async ({ page }) => {
  await page.goto("/auth/confirmar");
  await expect(page.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
  await page.goto("/auth/confirmar?error_code=otp_expired");
  await expect(page.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
  await page.goto("/auth/confirmar?token_hash=pkce_inventado123&type=email");
  await page.getByRole("button", { name: "Confirmar mi correo" }).click();
  await expect(page.locator("form [role=alert]")).toContainText("venció o ya se usó");
});

test.describe("dentro de TikTok", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_32.5.0" });
  test("explica cómo abrir en el navegador y deja entrar con correo", async ({ page }) => {
    for (const ruta of ["/entrar", "/registro"]) {
      await page.goto(ruta);
      await expect(page.getByText("Estás dentro de TikTok")).toBeVisible();
      await expect(page.getByText("Abrir en el navegador")).toBeVisible();
      await expect(page.getByRole("link", { name: "Continuar con Google" })).toHaveCount(0);
      await expect(page.getByLabel("Correo")).toBeVisible();
    }
  });
});

test("las páginas de la cuenta no se indexan y no se guardan en caché", async ({ page, request }) => {
  await page.goto("/entrar");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await crearCuenta(page, request);
  const r = await page.goto("/panel");
  expect(r!.headers()["cache-control"]).toMatch(/no-store|private/);
});

test("accesibilidad y ancho de las pantallas de acceso", async ({ page, request }) => {
  const revisar = async (ruta: string) => {
    for (const ancho of [320, 390, 1280]) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.goto(ruta);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `desborde en ${ruta} a ${ancho}px`).toBeLessThanOrEqual(ancho);
    }
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => [ruta, v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  };
  for (const ruta of ["/entrar", "/registro", "/recuperar", "/auth/confirmar?token_hash=pkce_abcdefgh&type=email", "/cuenta-eliminada"]) await revisar(ruta);
  await crearCuenta(page, request);
  for (const ruta of ["/panel", "/cuenta"]) await revisar(ruta);
});
