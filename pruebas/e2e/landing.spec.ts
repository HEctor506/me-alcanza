import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Cada prueba usa su propia "IP" para no chocar con el límite de peticiones de las demás.
test.beforeEach(async ({ context, page }, info) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/status of (4|5)\d\d|ERR_/.test(m.text()) && errores.push(m.text()));
  info.annotations.push({ type: "errores", description: "" });
  (page as unknown as { errores: string[] }).errores = errores;
  await context.setExtraHTTPHeaders({ "x-nf-client-connection-ip": `test-${info.testId}-${info.retry}` });
});
test.afterEach(({ page }) => expect((page as unknown as { errores: string[] }).errores).toEqual([]));

const correoNuevo = () => `prueba-${Date.now()}-${Math.floor(Math.random() * 1e6)}@correo.com`;

test("la demo responde sí, con ahorro, no y dato faltante", async ({ page }) => {
  await page.goto("/");
  const r = page.getByRole("status").first();
  await expect(r).toContainText("Sí te alcanza");
  await expect(r).toContainText("$263");
  const precio = page.getByLabel("¿Cuánto cuesta lo que quieres?");
  await precio.fill("340");
  await expect(r).toContainText("Solo tocando tu ahorro");
  await precio.fill("400,50");
  await expect(r).toContainText("Todavía no");
  await expect(r).toContainText("Te faltan $92.50. Con tu ahorro mensual lo juntas en 2 meses.");
  await page.getByLabel("Quieres ahorrar").fill("0");
  await expect(r).toContainText("Te faltan $42.50.");
  await expect(r).not.toContainText("juntas");
  await page.getByLabel("Te entra al mes").fill("");
  await expect(r).toContainText("Escribe cuánto te entra");
  await page.getByLabel("Ya gastaste").fill("abc");
  await expect(r).toContainText("Revisa los números");
});

test("los montos de la demo nunca salen del navegador", async ({ page }) => {
  const envios: string[] = [];
  page.on("request", (q) => q.method() === "POST" && envios.push(q.postData() ?? ""));
  await page.goto("/?utm_source=TikTok");
  await page.getByLabel("¿Cuánto cuesta lo que quieres?").fill("98765");
  await expect.poll(() => envios.length).toBe(2);
  expect(envios.map((e) => JSON.parse(e))).toEqual([{ nombre: "visita", origen: "tiktok" }, { nombre: "demo_usada", origen: "tiktok" }]);
});

test("la lista de espera valida, guarda y confirma", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Avísame cuando salga" }).click();
  const boton = page.getByRole("button", { name: "Avísame" });
  const alerta = page.locator("form [role=alert]");
  await boton.click();
  await expect(alerta).toContainText("Escribe un correo completo");
  await expect(page.getByLabel("Tu correo")).toBeFocused();
  await page.getByLabel("Tu correo").fill(correoNuevo());
  await boton.click();
  await expect(alerta).toContainText("Marca la casilla");
  await page.getByRole("checkbox").check();
  await boton.click();
  await expect(page.getByText("Listo, estás en la lista")).toBeVisible();
});

test("si el servidor falla o no hay internet, lo dice y conserva el correo", async ({ page, context }) => {
  await page.goto("/");
  await page.getByLabel("Tu correo").fill("ana@correo.com");
  await page.getByRole("checkbox").check();
  const boton = page.getByRole("button", { name: "Avísame" });
  await page.route("**/api/lista-espera", (r) => r.fulfill({ status: 503, body: "{}" }));
  await boton.click();
  await expect(page.locator("form [role=alert]")).toContainText("No pudimos guardar tu correo");
  await page.unroute("**/api/lista-espera");
  await context.setOffline(true);
  await boton.click();
  await expect(page.locator("form [role=alert]")).toContainText("No hay conexión");
  await expect(page.getByLabel("Tu correo")).toHaveValue("ana@correo.com");
  await context.setOffline(false);
});

test("el límite de peticiones corta el abuso", async ({ request, baseURL }, info) => {
  const enviar = (i: number) => request.post("/api/lista-espera", {
    headers: { origin: baseURL!, "x-nf-client-connection-ip": `abuso-${info.testId}` }, data: { correo: `a${i}-${correoNuevo()}`, acepta: true },
  });
  const estados: number[] = [];
  for (let i = 0; i < 22; i++) estados.push((await enviar(i)).status());
  expect(estados.slice(0, 20).every((s) => s === 200)).toBe(true);
  expect(estados.at(-1)).toBe(429);
});

for (const ruta of ["/", "/privacidad", "/no-existe"]) {
  test(`accesibilidad y ancho en ${ruta}`, async ({ page }) => {
    for (const ancho of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width: ancho, height: 800 });
      await page.goto(ruta);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `desborde a ${ancho}px`).toBeLessThanOrEqual(ancho);
    }
    await page.locator("details").evaluateAll((l) => l.forEach((d) => d.setAttribute("open", "")));
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  });
}

test("enlaces internos, SEO y cabeceras de seguridad", async ({ page, request }) => {
  const res = await page.goto("/");
  expect(res!.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(res!.headers()["x-powered-by"]).toBeUndefined();
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /te alcanza/);
  for (const h of await page.locator('a[href^="#"]').evaluateAll((l) => l.map((a) => a.getAttribute("href")!))) await expect(page.locator(h), h).toHaveCount(1);
  JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  for (const r of ["/robots.txt", "/sitemap.xml", "/icon.svg", "/apple-icon", "/opengraph-image", "/privacidad"]) expect((await request.get(r)).status(), r).toBe(200);
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /");
});

test("la página termina de cargar sin peticiones colgadas", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle", timeout: 10_000 });
});
