import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// Pagos con el Freemius falso de supabase-falso.mjs: la página de pago cobra al instante, avisa a la app con un
// webhook firmado y vuelve a /pro/listo. Nada sale a internet.
const SUPABASE = "http://127.0.0.1:4311";

test.beforeEach(async ({ page, context }, info) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/status of (4|5)\d\d|ERR_/.test(m.text()) && errores.push(m.text()));
  (page as unknown as { errores: string[] }).errores = errores;
  await context.setExtraHTTPHeaders({ "x-nf-client-connection-ip": `pagos-${info.testId}-${info.retry}` });
});
test.afterEach(({ page }) => expect((page as unknown as { errores: string[] }).errores).toEqual([]));

/** Cuenta confirmada y con la prueba de 14 días ya vencida (plan Gratis). */
async function cuentaGratis(page: Page, request: APIRequestContext, prefijo = "pago") {
  const correo = `${prefijo}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@correo.com`;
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
  await request.post(`${SUPABASE}/_pruebas/cuenta`, { data: { correo, vencer: true } });
  return correo;
}
const plan = (page: Page) => page.getByRole("region", { name: "Plan", exact: true });
const fs = (request: APIRequestContext, data: object) => request.post(`${SUPABASE}/_pruebas/freemius`, { data });
async function licenciaDe(request: APIRequestContext, correo: string) {
  const lista = (await (await fs(request, { correo })).json()) as string[];
  expect(lista).toHaveLength(1);
  return lista[0]!;
}
async function pagar(page: Page, ciclo: "al año" | "al mes") {
  await page.goto("/cuenta");
  await plan(page).getByRole("link", { name: new RegExp(`Pro ${ciclo}`) }).click();
}

test("pasar a Pro al año: el aviso firmado da Pro y el regreso lo confirma", async ({ page, request }) => {
  await cuentaGratis(page, request);
  await page.goto("/panel");
  await expect(page.getByText("Plan Gratis.")).toBeVisible();
  await page.getByRole("link", { name: "Pasar a Pro" }).click();
  await expect(page).toHaveURL(/\/cuenta#t-plan$/);
  await expect(plan(page).getByText("$14.99")).toBeVisible();
  await expect(plan(page).getByText("$2.99")).toBeVisible();

  await pagar(page, "al año");
  await expect(page).toHaveURL(/\/cuenta\?pago=listo$/);
  await expect(page.getByText("¡Gracias! Tu pago quedó listo.")).toBeVisible();
  await expect(plan(page).getByText(/Pro anual\. Se renueva el/)).toBeVisible();
  await expect(plan(page).getByRole("link", { name: /Pro al año/ })).toHaveCount(0);
  await page.goto("/panel");
  await expect(page.getByText("Plan Pro.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Pasar a Pro" })).toHaveCount(0);
});

test("sin aviso, el regreso firmado basta; con la firma mala queda pendiente hasta que llega el aviso", async ({ page, request }) => {
  await cuentaGratis(page, request, "sinaviso");
  await pagar(page, "al mes");
  await expect(page).toHaveURL(/\/cuenta\?pago=listo$/);
  await expect(plan(page).getByText("Pro mensual.")).toBeVisible();

  await page.context().clearCookies();
  const correo = await cuentaGratis(page, request, "sinaviso-firmamala");
  await pagar(page, "al mes");
  await expect(page).toHaveURL(/\/cuenta\?pago=pendiente$/);
  await expect(page.getByText("Estamos confirmando tu pago")).toBeVisible();
  await expect(plan(page).getByText("Gratis.")).toBeVisible();
  const r = await fs(request, { licencia: await licenciaDe(request, correo), aviso: "license.created" });
  expect((await r.json()).estado).toBe(200);
  await page.reload();
  await expect(plan(page).getByText("Pro mensual.")).toBeVisible();
  await expect(page.getByText("Estamos confirmando tu pago")).toHaveCount(0);
});

test("cancelar la renovación: sigue en Pro hasta que vence y después pasa a Gratis", async ({ page, request }) => {
  const correo = await cuentaGratis(page, request);
  await pagar(page, "al mes");
  await expect(plan(page).getByText(/Pro mensual\. Se renueva el/)).toBeVisible();

  await plan(page).getByText("Cancelar la renovación").first().click();
  const boton = plan(page).getByRole("button", { name: "Cancelar la renovación" });
  await boton.click();
  await expect(plan(page).getByText("Marca la casilla para confirmar.")).toBeVisible();
  await plan(page).getByLabel("Sí, quiero cancelar la renovación.").check();
  await boton.click();
  // La página se actualiza sola con el estado que devuelve Freemius.
  await expect(plan(page).getByText(/Cancelaste la renovación: sigues con Pro hasta el/)).toBeVisible();
  await expect(plan(page).getByRole("button", { name: "Cancelar la renovación" })).toHaveCount(0);
  await page.goto("/cuenta");
  await expect(plan(page).getByText(/Cancelaste la renovación: sigues con Pro hasta el/)).toBeVisible();
  await page.goto("/panel");
  await expect(page.getByText("Plan Pro.")).toBeVisible();

  // Llega la fecha: Freemius avisa que venció y la cuenta vuelve a Gratis sin perder nada.
  const licencia = await licenciaDe(request, correo);
  expect((await (await fs(request, { licencia, vencer: true, aviso: "license.expired" })).json()).estado).toBe(200);
  await page.goto("/cuenta");
  await expect(plan(page).getByText("Gratis.")).toBeVisible();
  await expect(plan(page).getByRole("link", { name: /Pro al año/ })).toBeVisible();
});

test("avisos: sin firma válida no hacen nada, repetidos se procesan una vez y un reembolso quita Pro", async ({ page, request }) => {
  const correo = await cuentaGratis(page, request);
  await pagar(page, "al año");
  await expect(plan(page).getByText(/Pro anual/)).toBeVisible();
  const licencia = await licenciaDe(request, correo);

  // Sin firma, con firma mala o con otro cuerpo: 401 y la licencia no cambia.
  const sinFirma = await request.post("/api/freemius/webhook", { data: { type: "license.cancelled", objects: { license: { id: licencia } } } });
  expect(sinFirma.status()).toBe(401);
  await fs(request, { licencia, cancelar: true });
  expect((await (await fs(request, { licencia, aviso: "license.cancelled", firmaMala: true })).json()).estado).toBe(401);
  await page.reload();
  await expect(plan(page).getByText(/Pro anual/)).toBeVisible();

  // El mismo aviso dos veces: la segunda responde "repetido" sin volver a procesar.
  const primero = (await (await fs(request, { licencia, aviso: "payment.refund", id: `ev_reembolso_${licencia}` })).json()) as { estado: number; cuerpo: Record<string, unknown> };
  expect(primero).toMatchObject({ estado: 200, cuerpo: { ok: true, resultado: "ok" } });
  const segundo = (await (await fs(request, { licencia, aviso: "payment.refund", id: `ev_reembolso_${licencia}` })).json()) as { cuerpo: Record<string, unknown> };
  expect(segundo.cuerpo).toMatchObject({ ok: true, repetido: true });
  // Un aviso que no cambia el acceso se anota y se ignora.
  expect(((await (await fs(request, { licencia, aviso: "license.renewal_reminder.sent" })).json()) as { cuerpo: unknown }).cuerpo).toMatchObject({ ignorado: true });

  await page.reload();
  await expect(plan(page).getByText("Gratis.")).toBeVisible();
});

test("la licencia borrada en Freemius deja de dar Pro; otro plan no da Pro", async ({ page, request }) => {
  const correo = await cuentaGratis(page, request);
  await pagar(page, "al año");
  await expect(plan(page).getByText(/Pro anual/)).toBeVisible();
  const licencia = await licenciaDe(request, correo);
  await fs(request, { licencia, plan: "9999", aviso: "license.plan.changed" });
  await page.reload();
  await expect(plan(page).getByText("Gratis.")).toBeVisible();
  await fs(request, { licencia, plan: "5678", aviso: "license.plan.changed" });
  await page.reload();
  await expect(plan(page).getByText(/Pro anual/)).toBeVisible();
  await fs(request, { licencia, borrar: true, aviso: "license.deleted" });
  await page.reload();
  await expect(plan(page).getByText("Gratis.")).toBeVisible();
});

test("accesibilidad y ancho de los precios y de la suscripción", async ({ page, request }) => {
  const revisar = async () => {
    for (const ancho of [320, 390, 1280]) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.goto("/cuenta");
      await page.locator("details").evaluateAll((l) => l.forEach((d) => d.setAttribute("open", "")));
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `desborde a ${ancho}px`).toBeLessThanOrEqual(ancho);
    }
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  };
  await cuentaGratis(page, request);
  await revisar();
  await pagar(page, "al mes");
  await expect(plan(page).getByText(/Pro mensual/)).toBeVisible();
  await revisar();
});
