import { expect, test, type Page } from "@playwright/test";

// Cabeceras de seguridad (src/lib/seguridad/cabeceras.ts) y CSP con nonce en las páginas dinámicas (src/proxy.ts).

const ESTATICAS = ["/", "/privacidad", "/cuenta-eliminada"];
const DINAMICAS = ["/entrar", "/registro", "/recuperar", "/auth/confirmar?token_hash=pkce_abcdefgh&type=email"];

/** Junta las violaciones de CSP que vea el navegador. */
async function vigilarCsp(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { violaciones: string[] }).violaciones = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as unknown as { violaciones: string[] }).violaciones.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}:${e.columnNumber} ${e.sample}`));
  });
  return () => page.evaluate(() => (window as unknown as { violaciones: string[] }).violaciones);
}

test("cabeceras de seguridad en todas las respuestas", async ({ request }) => {
  for (const ruta of [...ESTATICAS, ...DINAMICAS, "/robots.txt", "/manifest.webmanifest"]) {
    const h = (await request.get(ruta, { maxRedirects: 0 })).headers();
    expect(h["strict-transport-security"], ruta).toBe("max-age=63072000; includeSubDomains");
    expect(h["x-content-type-options"], ruta).toBe("nosniff");
    expect(h["x-frame-options"], ruta).toBe("DENY");
    expect(h["referrer-policy"], ruta).toMatch(/strict-origin-when-cross-origin|no-referrer/);
    expect(h["permissions-policy"], ruta).toContain("camera=()");
    expect(h["cross-origin-opener-policy"], ruta).toBe("same-origin");
    expect(h["content-security-policy"], ruta).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"], ruta).toContain("object-src 'none'");
    expect(h["x-powered-by"], ruta).toBeUndefined();
  }
});

test("las páginas dinámicas usan un nonce nuevo en cada visita y sin 'unsafe-inline' en scripts", async ({ page, request }) => {
  for (const ruta of DINAMICAS) {
    const r = await request.get(ruta);
    const csps = r.headersArray().filter((x) => x.name.toLowerCase() === "content-security-policy");
    expect(csps, `${ruta}: una sola CSP`).toHaveLength(1);
    const scripts = csps[0]!.value.split(";").find((d) => d.trim().startsWith("script-src"))!;
    expect(scripts, ruta).toContain("'strict-dynamic'");
    expect(scripts, ruta).not.toContain("'unsafe-inline'");
    const nonce = scripts.match(/'nonce-([^']+)'/)?.[1];
    expect(nonce, ruta).toBeTruthy();
    // Todos los scripts de la página llevan el nonce de esta visita.
    const html = await r.text();
    const etiquetas = html.match(/<script\b[^>]*>/g) ?? [];
    expect(etiquetas.length, ruta).toBeGreaterThan(0);
    for (const s of etiquetas) if (!s.includes('type="application/ld+json"')) expect(s, ruta).toContain(`nonce="${nonce}"`);
    const otra = (await request.get(ruta)).headers()["content-security-policy"];
    expect(otra, `${ruta}: nonce distinto`).not.toContain(nonce!);
  }

  // Con el nonce la página funciona (React se hidrata) y el navegador no bloquea nada.
  const violaciones = await vigilarCsp(page);
  await page.goto("/entrar");
  await page.getByRole("button", { name: "Mostrar la contraseña" }).click();
  await expect(page.getByLabel("Contraseña", { exact: true })).toHaveAttribute("type", "text");
  expect(await violaciones()).toEqual([]);
});

test("las páginas estáticas no se rompen con su CSP", async ({ page }) => {
  const violaciones = await vigilarCsp(page);
  for (const ruta of ESTATICAS) {
    const r = await page.goto(ruta);
    expect(r!.headers()["content-security-policy"], ruta).toContain("script-src 'self' 'unsafe-inline'");
    await page.waitForLoadState("networkidle");
    expect(await violaciones(), ruta).toEqual([]);
  }
});

test("nadie puede meter la app en un marco de otra web", async ({ page }) => {
  const respuesta = page.waitForResponse((r) => r.url().endsWith("/entrar"));
  await page.setContent('<iframe src="http://localhost:4310/entrar" title="intento"></iframe>');
  expect((await respuesta).status()).toBe(200); // el servidor respondió, pero el navegador no lo muestra
  await page.waitForTimeout(500);
  await expect(page.frameLocator("iframe").getByRole("heading", { name: "Entra a tu cuenta" })).toHaveCount(0);
});
