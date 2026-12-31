import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const SUPABASE = "http://127.0.0.1:4311";

test.beforeEach(async ({ page, context }, info) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/status of (4|5)\d\d|ERR_/.test(m.text()) && errores.push(m.text()));
  page.on("dialog", (d) => d.accept());
  (page as unknown as { errores: string[] }).errores = errores;
  await context.setExtraHTTPHeaders({ "x-nf-client-connection-ip": `pro-${info.testId}-${info.retry}` });
});
test.afterEach(({ page }) => expect((page as unknown as { errores: string[] }).errores).toEqual([]));

async function cuentaNueva(page: Page, request: APIRequestContext) {
  const correo = `pro-${Date.now()}-${Math.floor(Math.random() * 1e6)}@correo.com`;
  await page.goto("/registro");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña", { exact: true }).fill("una-clave-larga-1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Revisa tu correo")).toBeVisible();
  const correos = (await (await request.get(`${SUPABASE}/_pruebas/correos?correo=${correo}`)).json()) as { enlace: string }[];
  await page.goto(correos.at(-1)!.enlace);
  await page.getByRole("button", { name: "Confirmar mi correo" }).click();
  await expect(page).toHaveURL(/\/panel$/);
  return correo;
}
const cambiarCuenta = (request: APIRequestContext, data: object) => request.post(`${SUPABASE}/_pruebas/cuenta`, { data });
const aviso = (page: Page) => page.locator("#tMsg");
const vista = (page: Page, nombre: string) => page.getByRole("navigation", { name: "Vistas" }).getByRole("link", { name: nombre }).click();
const compromisos = (page: Page) => page.getByRole("region", { name: /^Compromisos y cuentas de/ });
async function empezar(page: Page) {
  const intro = page.getByRole("region", { name: "Empecemos (30 segundos)" });
  await intro.getByLabel("Sueldo o ingreso mensual").fill("600");
  await intro.getByRole("button", { name: "Empezar" }).click();
  await expect(page.getByRole("form", { name: "Registrar un pago o ingreso" })).toBeVisible();
}
async function sinFallasDeAccesibilidad(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
}

test("deudas y cobros en Pro: cuentan en el mes y se descargan para Excel", async ({ page, request }) => {
  await cuentaNueva(page, request);
  await empezar(page);
  const c = compromisos(page);

  await c.getByRole("tab", { name: "Mis deudas" }).click();
  await c.getByLabel("Deuda", { exact: true }).fill("Celular");
  await c.getByLabel("Cuota mensual").fill("30");
  await c.getByLabel("Día de pago").fill("10");
  await c.getByLabel("Total de cuotas").fill("3");
  await c.getByLabel("Cuotas ya pagadas").fill("1");
  await c.getByRole("button", { name: "Agregar" }).click();
  await expect(aviso(page)).toHaveText("Agregado: Celular");
  await expect(c).toContainText("Cuota 1 de 3 pagada · te faltan $60 · día 10");
  await c.getByRole("button", { name: "Pagar cuota Celular" }).click();
  await expect(aviso(page)).toHaveText("Pagado: Celular por $30");
  await expect(c).toContainText("Cuota 2 de 3 pagada · te faltan $30");
  await expect(page.locator("#kOut")).toHaveText("$30");
  await expect(page.getByRole("list", { name: "Movimientos" })).toContainText("Deudas · Celular");

  await c.getByLabel("Deuda", { exact: true }).fill("Préstamo familiar");
  await c.getByLabel("Tipo").selectOption("fija");
  await expect(c.getByLabel("Total de cuotas")).toBeHidden();
  await c.getByLabel("Pago mensual").fill("20");
  await c.getByLabel("Día de pago").fill("28");
  await c.getByRole("button", { name: "Agregar" }).click();
  await expect(c).toContainText("Pago fijo mensual sin fecha de fin · día 28");

  await c.getByRole("tab", { name: "Me deben" }).click();
  await c.getByLabel("¿Quién te debe?").fill("Pedro");
  await c.getByLabel("Monto", { exact: true }).fill("20");
  await c.getByLabel("Nota").fill("El taxi");
  await c.getByRole("button", { name: "Agregar" }).click();
  await expect(page.locator("#kDeben")).toHaveText("$20");
  await expect(page.locator("#kIn")).toHaveText("$0"); // lo que te deben no cuenta hasta cobrarlo
  await c.getByRole("button", { name: "Ya me pagó Pedro" }).click();
  await expect(aviso(page)).toHaveText("Pedro te pagó $20: sumado a ingresos");
  await expect(page.locator("#kIn")).toHaveText("$20");
  await expect(page.locator("#kDeben")).toHaveText("$0");
  await expect(c).toContainText("Te pagó el");
  await sinFallasDeAccesibilidad(page);

  await vista(page, "Tabla");
  await page.getByRole("combobox", { name: "Tipo" }).selectOption("deuda");
  await expect(page.getByRole("table")).toContainText("Celular");
  await expect(page.locator(".ttot")).toContainText("Te falta en total (cuotas)$30");
  const [descarga] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Descargar para Excel" }).click()]);
  expect(descarga.suggestedFilename()).toMatch(/^me-alcanza-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const ruta = await descarga.path();
  const { readFileSync } = await import("node:fs");
  expect(readFileSync(ruta).subarray(0, 2).toString()).toBe("PK");
  await sinFallasDeAccesibilidad(page);
});

test("al terminar la prueba: solo lectura, sin Excel, y el historial de ahorro se puede corregir", async ({ page, request }) => {
  const correo = await cuentaNueva(page, request);
  await empezar(page);
  const c = compromisos(page);
  await c.getByRole("tab", { name: "Mis deudas" }).click();
  await c.getByLabel("Deuda", { exact: true }).fill("Tarjeta");
  await c.getByLabel("Cuota mensual").fill("40");
  await c.getByLabel("Día de pago").fill("15");
  await c.getByLabel("Total de cuotas").fill("6");
  await c.getByRole("button", { name: "Agregar" }).click();
  await expect(c).toContainText("Tarjeta");
  await c.getByRole("tab", { name: "Me deben" }).click();
  await c.getByLabel("¿Quién te debe?").fill("Pedro");
  await c.getByLabel("Monto", { exact: true }).fill("10");
  await c.getByRole("button", { name: "Agregar" }).click();
  await expect(c).toContainText("Pedro");

  await vista(page, "Ahorros");
  const metas = page.getByRole("region", { name: "Mis metas" });
  for (const nombre of ["Viaje", "Laptop"]) {
    await metas.getByLabel("Nueva meta").fill(nombre);
    await metas.getByLabel("Cuánto necesitas").fill("100");
    await metas.getByRole("button", { name: "Crear meta" }).click();
    await expect(aviso(page)).toHaveText(`Meta creada: ${nombre}. ¡Vamos por ella!`);
  }
  const ahorro = page.getByRole("form", { name: "Guardar o retirar ahorro" });
  await ahorro.getByLabel("Para").selectOption({ label: "Laptop" });
  await ahorro.getByLabel("Monto a ahorrar").fill("5");
  await ahorro.getByRole("button", { name: "Guardar ahorro" }).click();
  await expect(aviso(page)).toHaveText("Guardaste $5. ¡Bien hecho!");

  await cambiarCuenta(request, { correo, vencer: true });
  await page.reload();
  await expect(metas).toContainText("solo tu primera meta recibe ahorros");
  await expect(metas).toContainText("El plan Gratis incluye 1 meta.");
  await expect(metas.getByLabel("Nueva meta")).toHaveCount(0);
  await expect(metas.getByRole("button", { name: "Editar Viaje" })).toBeVisible();
  await expect(metas.getByRole("button", { name: "Editar Laptop" })).toHaveCount(0);
  await expect(ahorro.getByLabel("Para").locator("option")).toHaveText(["Todas mis metas (fondo general)", "Viaje"]);
  // El aporte a la meta bloqueada se puede borrar desde el historial (borrar lo propio siempre se permite).
  await expect(metas).toContainText("$5 de $100");
  await page.getByRole("list", { name: "Historial de ahorros" }).getByRole("button", { name: "Eliminar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sí, eliminar" }).click();
  await expect(metas).not.toContainText("$5 de $100");
  await sinFallasDeAccesibilidad(page);

  await vista(page, "Dinero");
  await page.getByRole("button", { name: "Tu cuenta" }).click();
  await expect(page.locator("#menu")).toContainText("Plan: Gratis");
  await page.keyboard.press("Escape");
  await c.getByRole("tab", { name: "Mis deudas" }).click();
  await expect(c).toContainText("siguen contando");
  await expect(c.getByLabel("Deuda", { exact: true })).toHaveCount(0);
  await expect(c.getByRole("button", { name: "Pagar cuota Tarjeta" })).toBeVisible();
  await c.getByRole("tab", { name: "Me deben" }).click();
  await expect(c.getByRole("button", { name: "Ya me pagó Pedro" })).toHaveCount(0);
  await expect(c.getByRole("button", { name: "Eliminar Pedro" })).toBeVisible();
  await sinFallasDeAccesibilidad(page);

  await vista(page, "Tabla");
  await expect(page.getByText("Descargar para Excel es del plan Pro.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Descargar para Excel" })).toHaveCount(0);
  expect((await page.request.get("/panel/exportar")).status()).toBe(403);
});

test("administración: solo admins; ve cuentas y conteos, nunca montos; extiende la prueba", async ({ page, request }) => {
  const usuario = await cuentaNueva(page, request);
  await empezar(page);
  await page.getByLabel("Monto", { exact: true }).fill("98765");
  await page.getByRole("button", { name: "Registrar pago" }).click();
  await expect(page.locator("#kOut")).toHaveText("$98.765");
  await cambiarCuenta(request, { correo: usuario, vencer: true });
  expect((await page.goto("/admin"))!.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);

  await page.context().clearCookies();
  const admin = await cuentaNueva(page, request);
  await cambiarCuenta(request, { correo: admin, rol: "admin" });
  await page.goto("/panel");
  await page.getByRole("button", { name: "Tu cuenta" }).click();
  await page.getByRole("link", { name: "Admin" }).click();
  await expect(page.getByRole("heading", { name: "Administración" })).toBeVisible();
  await page.getByLabel("Buscar por correo o nombre").fill(usuario);
  await page.getByRole("button", { name: "Buscar" }).click();
  const fila = page.getByRole("region", { name: /^Usuarios/ }).getByRole("listitem").filter({ hasText: usuario });
  await expect(fila).toContainText("Gratis");
  await expect(page.locator("main")).not.toContainText(/98[.,]765/);
  await fila.getByLabel(`Días de prueba para ${usuario}`).fill("7");
  await fila.getByRole("button", { name: "Dar días de Pro" }).click();
  await expect(page.getByText("Prueba extendida 7 días.")).toBeVisible();
  await expect(page.getByRole("region", { name: /^Usuarios/ }).getByRole("listitem").filter({ hasText: usuario })).toContainText("Pro de prueba hasta");
  await expect(page.getByRole("region", { name: "Últimos cambios de administradores" })).toContainText(`Dio días de Pro (7 días) a ${usuario}`);

  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  for (const ancho of [320, 1280]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `desborde a ${ancho}px`).toBeLessThanOrEqual(ancho);
  }
});

test("iconos para instalar en el celular", async ({ request }) => {
  for (const t of ["192", "512"]) {
    const r = await request.get(`/iconos/${t}`);
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toBe("image/png");
  }
  expect((await request.get("/iconos/999")).status()).toBe(404);
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
});
