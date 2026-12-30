import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const SUPABASE = "http://127.0.0.1:4311";

test("del registro a «¿Me alcanza?» con tus propios datos", async ({ page, context, request }, info) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("dialog", (d) => d.accept());
  await context.setExtraHTTPHeaders({ "x-nf-client-connection-ip": `panel-${info.testId}-${info.retry}` });

  const correo = `panel-${Date.now()}@correo.com`;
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

  const libre = page.getByTestId("libre");
  const seccion = (n: string) => page.getByRole("region", { name: n });
  const ajustes = seccion("Tu sueldo y ahorro");
  await ajustes.getByLabel("Sueldo o ingreso mensual").fill("600");
  await ajustes.getByLabel("Quiero ahorrar al mes").fill("50");
  await ajustes.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(libre).toHaveText("$550");

  const anotar = seccion("Anotar");
  await anotar.getByLabel("Monto").fill("abc");
  await anotar.getByRole("button", { name: "Registrar" }).click();
  await expect(anotar.getByRole("alert")).toContainText("monto válido");
  await expect(anotar.getByLabel("Monto")).toHaveValue("abc");
  await anotar.getByLabel("Monto").fill("100");
  await anotar.getByRole("button", { name: "Registrar" }).click();
  await expect(libre).toHaveText("$450");
  await expect(anotar.getByLabel("Monto")).toHaveValue("");

  await page.getByRole("button", { name: "Editar" }).click();
  await seccion("Editar movimiento").getByLabel("Monto").fill("80");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(libre).toHaveText("$470");

  const fijos = seccion("Gastos fijos");
  await fijos.getByLabel("Nombre del gasto fijo").fill("Internet");
  await fijos.getByLabel("Monto mensual").fill("25");
  await fijos.getByLabel("Día de pago").fill("5");
  await fijos.getByRole("button", { name: "Agregar" }).click();
  await expect(libre).toHaveText("$445");
  await fijos.getByRole("button", { name: "Marcar pagado" }).click();
  await expect(fijos).toContainText("pagado");
  await expect(libre).toHaveText("$445");

  await ajustes.getByLabel("Nueva meta").fill("Viaje");
  await ajustes.getByLabel("Cuánto necesitas").fill("500");
  await ajustes.getByRole("button", { name: "Crear meta" }).click();
  await ajustes.getByLabel("Monto para Viaje").fill("70");
  await ajustes.locator('button[value="guardar"]').click();
  await expect(libre).toHaveText("$425");

  await page.getByLabel("¿Cuánto cuesta lo que quieres?").fill("425");
  await expect(seccion("¿Me alcanza?").getByRole("status")).toContainText("Sí te alcanza");
  await page.getByLabel("¿Cuánto cuesta lo que quieres?").fill("426");
  await expect(seccion("¿Me alcanza?").getByRole("status")).toContainText("Solo tocando tu ahorro");

  await page.getByRole("button", { name: "Borrar", exact: true }).first().click();
  await page.reload();
  await expect(page.getByTestId("libre")).toBeVisible();

  for (const ancho of [320, 390, 1280]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `desborde a ${ancho}px`).toBeLessThanOrEqual(ancho);
  }
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  expect((await request.get("/manifest.webmanifest")).status()).toBe(200);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath("panel.png"), fullPage: true });
  expect(errores).toEqual([]);
});
