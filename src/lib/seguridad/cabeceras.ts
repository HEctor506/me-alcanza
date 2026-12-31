/**
 * Cabeceras de seguridad. Sin "server-only": las usan next.config.ts (todas las respuestas) y el proxy
 * (páginas dinámicas, con nonce).
 *
 * Dos políticas de contenido (CSP), como recomienda la guía de Next 16 (node_modules/next/dist/docs/app/guides/content-security-policy.md):
 * - Páginas que se generan en cada visita (cuenta, panel, admin, acceso): nonce + 'strict-dynamic'. Solo corren
 *   los scripts que Next marca con el nonce de esa visita; un script inyectado no corre.
 * - Páginas estáticas (landing, privacidad): se generan al publicar y no pueden llevar nonce, así que usan
 *   'unsafe-inline' en scripts. No muestran datos de nadie.
 * Los estilos permiten 'unsafe-inline' en las dos: React escribe atributos style (barras del panel) y un nonce no los cubre.
 */

const desarrollo = process.env.NODE_ENV === "development";

function politica(scripts: string): string {
  return [
    "default-src 'self'",
    `script-src ${scripts}${desarrollo ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${desarrollo ? " ws:" : ""}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export const cspEstatica = () => politica("'self' 'unsafe-inline'");
export const cspConNonce = (nonce: string) => politica(`'self' 'nonce-${nonce}' 'strict-dynamic'`);

/** Nonce nuevo en cada visita (128 bits al azar). Web Crypto: funciona en el proxy y en Node. */
export function nuevoNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/** Para todas las respuestas (next.config.ts). La CSP de las páginas dinámicas la reemplaza el proxy. */
export const cabecerasSeguridad = (): { key: string; value: string }[] => [
  { key: "Content-Security-Policy", value: cspEstatica() },
  // Dos años y también los subdominios. Sin "preload": esa lista es difícil de dejar; decidirlo con el dominio propio.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" }, // navegadores viejos que no entienden frame-ancestors
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), hid=(), midi=(), magnetometer=(), gyroscope=(), accelerometer=(), display-capture=(), browsing-topics=()",
  },
];
