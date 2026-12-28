/** De dónde llegó la visita (?utm_source=tiktok), o null. */
export function leerOrigen(): string | null {
  const v = new URLSearchParams(window.location.search).get("utm_source")?.toLowerCase() ?? "";
  return /^[a-z0-9_-]{1,40}$/.test(v) ? v : null;
}

const enviados = new Set<string>();

/** Cuenta un evento una vez por carga. No envía montos ni nada que identifique a la persona. */
export function contar(nombre: "visita" | "demo_usada") {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (enviados.has(nombre) || nav.globalPrivacyControl || nav.doNotTrack === "1") return;
  enviados.add(nombre);
  void fetch("/api/eventos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nombre, origen: leerOrigen() }),
    keepalive: true,
  }).then((r) => r.text()).catch(() => {}); // leer la respuesta libera la conexión
}
