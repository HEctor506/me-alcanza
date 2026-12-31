import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const SUPABASE = "http://127.0.0.1:4311";

async function sinProblemas(page: Page, vista: string) {
  for (const ancho of [320, 390, 1280]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `desborde en ${vista} a ${ancho}px`).toBeLessThanOrEqual(ancho);
  }
  for (const ancho of [390, 1280]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => [vista, ancho, v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  }
}

test("del registro a «¿Me alcanza?» con tus propios datos", async ({ page, context, request }, info) => {
  test.setTimeout(120_000);
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("console", (m) => m.type() === "error" && errores.push(m.text()));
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

  // Bienvenida: moneda, sueldo y ahorro, como en la referencia.
  const intro = page.getByRole("region", { name: "Empecemos (30 segundos)" });
  await expect(intro).toBeVisible();
  await sinProblemas(page, "bienvenida");
  await intro.getByLabel("Sueldo o ingreso mensual").fill("600");
  await intro.getByLabel("Quiero ahorrar al mes").fill("50");
  await intro.getByRole("button", { name: "Empezar" }).click();

  const aviso = page.locator("#tMsg");
  const salio = page.locator("#kOut");
  const form = page.getByRole("form", { name: "Registrar un pago o ingreso" });
  const monto = form.getByLabel("Monto", { exact: true });
  await expect(form.getByRole("button", { name: "Registrar pago" })).toBeDisabled();
  await monto.fill("100");
  await form.getByRole("button", { name: "Supermercado" }).click();
  await form.getByLabel("Nota").fill("Compras");
  await form.getByRole("button", { name: "Registrar pago" }).click();
  await expect(aviso).toContainText(/^Pago de \$100 registrado a las \d\d:\d\d$/);
  await expect(salio).toHaveText("$100");
  await expect(monto).toHaveValue("");
  const lista = page.getByRole("list", { name: "Movimientos" });
  await expect(lista).toContainText("Supermercado · Compras");

  await form.getByRole("group", { name: "Tipo de movimiento" }).getByRole("button", { name: "Ingreso" }).click();
  await monto.fill("40,50");
  await form.getByRole("button", { name: "Registrar ingreso" }).click();
  await expect(page.locator("#kIn")).toHaveText("$40,50");
  await form.getByRole("group", { name: "Tipo de movimiento" }).getByRole("button", { name: "Pago / gasto" }).click();

  // ¿Me alcanza? Sueldo 600 − gastado 100 − ahorro mínimo 50 = 450 libres.
  const alcanza = page.getByRole("region", { name: "¿Me alcanza para…?" });
  const resultado = alcanza.locator("#res");
  await alcanza.getByLabel("Qué quiero comprar").fill("Audífonos");
  for (const [precio, titulo, texto] of <[string, string, string][]>[
    ["450", "Sí te alcanza", "Audífonos · $450. Te quedarían $0 libres"],
    ["451", "Solo tocando tu ahorro", "Te faltan $1 de plata libre."],
    ["600", "Todavía no", "Te faltan $150. Guardando $50 al mes, lo juntas en 3 meses."],
  ]) {
    await alcanza.getByLabel("Precio").fill(precio);
    await alcanza.getByRole("button", { name: "Ver si me alcanza" }).click();
    await expect(resultado).toContainText(titulo);
    await expect(resultado).toContainText(texto);
  }

  // Gasto fijo: agregar, pagar y deshacer el pago.
  const compromisos = page.getByRole("region", { name: /^Compromisos y cuentas de/ });
  await compromisos.getByLabel("Gasto fijo").fill("Internet");
  await compromisos.getByLabel("Monto mensual").fill("25");
  await compromisos.getByLabel("Día de pago").fill("5");
  await compromisos.getByLabel("Categoría").selectOption("Servicios");
  await compromisos.getByRole("button", { name: "Agregar" }).click();
  await expect(compromisos).toContainText("Servicios · día 5 de cada mes");
  await compromisos.getByRole("button", { name: "Pagar ahora Internet" }).click();
  await expect(aviso).toHaveText("Pagado: Internet por $25");
  await expect(salio).toHaveText("$125");
  await expect(lista).toContainText("Servicios · Internet");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(salio).toHaveText("$100");
  await expect(compromisos.getByRole("button", { name: "Pagar ahora Internet" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^5 de .*vence: Internet$/ })).toBeVisible();

  // Borrar con confirmación y deshacer.
  await lista.getByRole("listitem").filter({ hasText: "Supermercado" }).getByRole("button", { name: "Borrar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sí, eliminar" }).click();
  await expect(salio).toHaveText("$0");
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(salio).toHaveText("$100");
  await expect(lista).toContainText("Supermercado · Compras");

  // Tocar otro día del calendario registra en esa fecha y a la hora elegida.
  const hoyDia = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guayaquil", day: "numeric" }).format(new Date()));
  const otro = hoyDia === 1 ? 2 : 1;
  await page.getByRole("button", { name: new RegExp(`^${otro} de `) }).click();
  await expect(form).toContainText("Registrando para el");
  await form.getByLabel("Hora del registro").fill("08:30");
  await monto.fill("7");
  await form.getByRole("button", { name: "Registrar pago" }).click();
  await expect(aviso).toContainText(new RegExp(`^Pago de \\$7 registrado el ${otro} de .* a las 08:30$`));
  await expect(page.getByRole("button", { name: new RegExp(`^${otro} de .*gastado \\$7`) })).toBeVisible();
  await form.getByRole("button", { name: "Volver a hoy" }).click();
  await expect(form.locator("#para")).toBeHidden();
  await sinProblemas(page, "dinero");

  // Tabla: buscar, filtrar y ordenar.
  await page.getByRole("navigation", { name: "Vistas" }).getByRole("link", { name: "Tabla" }).click();
  await expect(page.getByRole("heading", { name: /^Tabla de / })).toBeVisible();
  const tabla = page.getByRole("table");
  await expect(page.locator("#tCnt")).toHaveText("3");
  await page.getByLabel("Buscar").fill("compras");
  await expect(page.locator("#tCnt")).toHaveText("1");
  await expect(tabla).toContainText("Supermercado");
  await page.getByLabel("Buscar").fill("");
  await page.getByRole("combobox", { name: "Tipo" }).selectOption("ingreso");
  await expect(page.locator("#tCnt")).toHaveText("1");
  await expect(tabla).toContainText("+$40,50");
  await page.getByRole("combobox", { name: "Tipo" }).selectOption("");
  await page.getByRole("button", { name: "Monto" }).click();
  await expect(tabla.getByRole("row").nth(1)).toContainText("−$100");
  await expect(page.getByText("Descargar para Excel es del plan Pro.").or(page.getByRole("link", { name: "Descargar para Excel" }))).toBeVisible();
  await sinProblemas(page, "tabla");

  // Ahorros: meta, ahorro general, retiro de más y logro.
  await page.getByRole("navigation", { name: "Vistas" }).getByRole("link", { name: "Ahorros" }).click();
  const metas = page.getByRole("region", { name: "Mis metas" });
  await metas.getByLabel("Nueva meta").fill("Viaje");
  await metas.getByLabel("Cuánto necesitas").fill("100");
  await metas.getByRole("button", { name: "Crear meta" }).click();
  await expect(aviso).toHaveText("Meta creada: Viaje. ¡Vamos por ella!");
  await expect(metas).toContainText("$0 de $100");
  const ahorro = page.getByRole("form", { name: "Guardar o retirar ahorro" });
  await ahorro.getByLabel("Monto a ahorrar").fill("60");
  await ahorro.getByRole("button", { name: "Guardar ahorro" }).click();
  await expect(aviso).toHaveText("Guardaste $60. ¡Bien hecho!");
  await expect(page.locator("#aTotal")).toHaveText("$60");
  await expect(metas).toContainText("$60 de $100");
  await ahorro.getByRole("group", { name: "Tipo de movimiento de ahorro" }).getByRole("button", { name: "Retirar" }).click();
  await ahorro.getByLabel("Monto a retirar").fill("61");
  await ahorro.getByRole("button", { name: "Registrar retiro" }).click();
  await expect(ahorro.getByRole("alert")).toContainText("No puedes retirar más de lo guardado");
  await ahorro.getByRole("group", { name: "Tipo de movimiento de ahorro" }).getByRole("button", { name: "Ahorrar" }).click();
  await ahorro.getByLabel("Para").selectOption({ label: "Viaje" });
  await ahorro.getByLabel("Monto a ahorrar").fill("40");
  await ahorro.getByRole("button", { name: "Guardar ahorro" }).click();
  await expect(aviso).toHaveText("¡Lo lograste! Completaste la meta Viaje.");
  await expect(page.getByRole("list", { name: "Historial de ahorros" })).toContainText("Viaje");
  await sinProblemas(page, "ahorros");

  // Todo queda guardado en la cuenta.
  await page.reload();
  await expect(page.locator("#aTotal")).toHaveText("$100");
  await page.getByRole("navigation", { name: "Vistas" }).getByRole("link", { name: "Dinero" }).click();
  await expect(salio).toHaveText("$107");

  // Menú de la cuenta (como en el boceto).
  await page.getByRole("button", { name: "Tu cuenta" }).click();
  await expect(page.locator("#menu")).toContainText(correo);
  await expect(page.locator("#menu")).toContainText("Plan:");
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Eliminar cuenta" })).toHaveAttribute("href", "/cuenta#t-eliminar");
  await page.keyboard.press("Escape");

  expect((await request.get("/manifest.webmanifest")).status()).toBe(200);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath("panel.png"), fullPage: true });
  expect(errores).toEqual([]);
});

test("datos de ejemplo: se ven como en la referencia y no se guardan", async ({ page, context, request }, info) => {
  await context.setExtraHTTPHeaders({ "x-nf-client-connection-ip": `panel-${info.testId}-${info.retry}` });
  const correo = `ejemplo-${Date.now()}@correo.com`;
  await page.goto("/registro");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña", { exact: true }).fill("una-clave-larga-1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Revisa tu correo")).toBeVisible();
  const correos = (await (await request.get(`${SUPABASE}/_pruebas/correos?correo=${correo}`)).json()) as { enlace: string }[];
  await page.goto(correos.at(-1)!.enlace);
  await page.getByRole("button", { name: "Confirmar mi correo" }).click();

  await page.getByRole("button", { name: "Ver con datos de ejemplo" }).click();
  await expect(page.locator("#kIn")).toHaveText("$600");
  await expect(page.locator("#kOut")).toHaveText("$177");
  await expect(page.getByText("Estos son datos de ejemplo: nada de esto se guarda.")).toBeVisible();
  await page.getByRole("form", { name: "Registrar un pago o ingreso" }).getByLabel("Monto", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Registrar pago" }).click();
  await expect(page.locator("#tMsg")).toHaveText("Son datos de ejemplo: no se guardan.");
  await page.screenshot({ path: info.outputPath("ejemplo.png"), fullPage: true });
  await page.getByRole("button", { name: "Salir de los datos de ejemplo" }).click();
  await expect(page.getByRole("region", { name: "Empecemos (30 segundos)" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: "Empecemos (30 segundos)" })).toBeVisible();
});
