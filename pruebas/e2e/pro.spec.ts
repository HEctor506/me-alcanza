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
const seccion = (page: Page, nombre: string) => page.getByRole("region", { name: nombre, exact: true });

test("deudas y cobros en Pro: cuentan en el cálculo y se exportan a Excel", async ({ page, request }) => {
  await cuentaNueva(page, request);
  const ajustes = seccion(page, "Tu sueldo y ahorro");
  await ajustes.getByLabel("Sueldo o ingreso mensual").fill("600");
  await ajustes.getByRole("button", { name: "Guardar", exact: true }).click();
  const libre = page.getByTestId("libre");
  await expect(libre).toHaveText("$600");

  const deudas = seccion(page, "Deudas");
  await deudas.getByLabel("Qué debes").fill("Celular");
  await deudas.getByLabel("Cuota mensual").fill("30");
  await deudas.getByLabel("Total de cuotas").fill("3");
  await deudas.getByLabel("Cuotas ya pagadas").fill("4");
  await deudas.getByLabel("Día de pago").fill("10");
  await deudas.getByRole("button", { name: "Agregar deuda" }).click();
  await expect(deudas.getByRole("alert")).toContainText("menos que el total");
  await deudas.getByLabel("Cuotas ya pagadas").fill("1");
  await deudas.getByRole("button", { name: "Agregar deuda" }).click();
  await expect(deudas).toContainText("Faltan 2 de 3 cuotas");
  await expect(libre).toHaveText("$570");
  await deudas.getByRole("button", { name: "Pagar cuota de Celular" }).click();
  await expect(deudas).toContainText("Faltan 1 de 3 cuotas");
  await expect(libre).toHaveText("$570"); // la cuota pasó de "por pagar" a "gastado"
  await expect(page.getByRole("list", { name: "Lista de movimientos" })).toContainText("Deuda · Celular");

  const cobros = seccion(page, "Te deben");
  await cobros.getByLabel("Quién te debe").fill("Pedro");
  await cobros.getByLabel("Cuánto").fill("20");
  await cobros.getByRole("button", { name: "Agregar cobro" }).click();
  await expect(cobros).toContainText("Por cobrar $20");
  await expect(libre).toHaveText("$570"); // lo que te deben no cuenta hasta cobrarlo
  await cobros.getByRole("button", { name: "Ya me pagó Pedro" }).click();
  await expect(cobros).toContainText("Cobrado el");
  await expect(libre).toHaveText("$590");

  // Editar un gasto fijo y una meta.
  const fijos = seccion(page, "Gastos fijos");
  await fijos.getByLabel("Nombre del gasto fijo").fill("Luz");
  await fijos.getByLabel("Monto mensual").fill("10");
  await fijos.getByLabel("Día de pago").fill("28");
  await fijos.getByRole("button", { name: "Agregar" }).click();
  await fijos.getByRole("button", { name: "Editar Luz" }).click();
  await fijos.getByLabel("Monto mensual").first().fill("15");
  await fijos.getByRole("button", { name: "Guardar" }).first().click();
  await expect(fijos).toContainText("Luz · $15");

  const [descarga] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Descargar Excel" }).click()]);
  expect(descarga.suggestedFilename()).toMatch(/^me-alcanza-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const ruta = await descarga.path();
  const { readFileSync } = await import("node:fs");
  expect(readFileSync(ruta).subarray(0, 2).toString()).toBe("PK");

  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
});

test("calendario: tocar un día anota en esa fecha y marca los vencimientos", async ({ page, request }) => {
  await cuentaNueva(page, request);
  const fijos = seccion(page, "Gastos fijos");
  await fijos.getByLabel("Nombre del gasto fijo").fill("Internet");
  await fijos.getByLabel("Monto mensual").fill("25");
  await fijos.getByLabel("Día de pago").fill("2");
  await fijos.getByRole("button", { name: "Agregar" }).click();
  const dia = page.getByRole("button", { name: /^Anotar el 2 de .*vence Internet/ });
  await expect(dia).toBeVisible();
  await dia.click();
  const anotar = seccion(page, "Anotar");
  await expect(anotar).toContainText(/Para el 2 de/);
  await anotar.getByLabel("Monto").fill("7");
  await anotar.getByRole("button", { name: "Registrar" }).click();
  await expect(page.getByRole("button", { name: /^Anotar el 2 de .*gastaste \$7/ })).toBeVisible();
  await expect(anotar).not.toContainText("Para el");
});

test("al terminar la prueba: solo lectura, sin Excel, y el historial de ahorro se puede corregir", async ({ page, request }) => {
  const correo = await cuentaNueva(page, request);
  const ajustes = seccion(page, "Tu sueldo y ahorro");
  for (const nombre of ["Viaje", "Laptop"]) {
    await ajustes.getByLabel("Nueva meta").fill(nombre);
    await ajustes.getByLabel("Cuánto necesitas").fill("100");
    await ajustes.getByRole("button", { name: "Crear meta" }).click();
    await expect(ajustes).toContainText(`${nombre}: $0`);
  }
  await ajustes.getByLabel("Monto para Laptop").fill("5");
  await ajustes.getByLabel("Monto para Laptop").locator("xpath=../..").getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(ajustes).toContainText("Laptop: $5");
  const deudas = seccion(page, "Deudas");
  await deudas.getByLabel("Qué debes").fill("Tarjeta");
  await deudas.getByLabel("Cuota mensual").fill("40");
  await deudas.getByLabel("Total de cuotas").fill("6");
  await deudas.getByLabel("Día de pago").fill("15");
  await deudas.getByRole("button", { name: "Agregar deuda" }).click();
  await expect(deudas).toContainText("Tarjeta");

  await cambiarCuenta(request, { correo, vencer: true });
  await page.reload();
  await expect(page.getByText("Plan Gratis.")).toBeVisible();
  await expect(ajustes).toContainText("solo tu primera meta recibe ahorros");
  await expect(ajustes.getByLabel("Monto para Viaje")).toBeVisible();
  await expect(ajustes.getByLabel("Monto para Laptop")).toHaveCount(0);
  await expect(ajustes.getByLabel("Nueva meta")).toHaveCount(0);
  await expect(deudas).toContainText("siguen contando");
  await expect(deudas.getByLabel("Qué debes")).toHaveCount(0);
  await expect(deudas.getByRole("button", { name: "Pagar cuota de Tarjeta" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Descargar Excel" })).toHaveCount(0);
  expect((await page.request.get("/panel/exportar")).status()).toBe(403);

  // El aporte a la meta bloqueada se puede borrar desde el historial (borrar lo propio siempre se permite).
  await ajustes.getByText(/Historial de ahorro/).click();
  await ajustes.getByRole("list", { name: "Historial de ahorro" }).getByRole("button", { name: "Borrar" }).click();
  await expect(ajustes).toContainText("Laptop: $0");
});

test("administración: solo admins; ve cuentas y conteos, nunca montos; extiende la prueba", async ({ page, request }) => {
  const usuario = await cuentaNueva(page, request);
  const anotar = seccion(page, "Anotar");
  await anotar.getByLabel("Monto").fill("98765");
  await anotar.getByRole("button", { name: "Registrar" }).click();
  await expect(page.getByTestId("libre")).toContainText("98,765");
  await cambiarCuenta(request, { correo: usuario, vencer: true });
  expect((await page.goto("/admin"))!.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);

  await page.context().clearCookies();
  const admin = await cuentaNueva(page, request);
  await cambiarCuenta(request, { correo: admin, rol: "admin" });
  await page.goto("/panel");
  await page.getByRole("link", { name: "Admin" }).click();
  await expect(page.getByRole("heading", { name: "Administración" })).toBeVisible();
  await page.getByLabel("Buscar por correo o nombre").fill(usuario);
  await page.getByRole("button", { name: "Buscar" }).click();
  const fila = page.getByRole("region", { name: /^Usuarios/ }).getByRole("listitem").filter({ hasText: usuario });
  await expect(fila).toContainText("Gratis");
  await expect(page.locator("main")).not.toContainText("98,765");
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
