/** Datos del producto en un solo lugar: precios, contacto y textos legales. */
export const sitio = {
  nombre: "¿Me alcanza?",
  descripcion: "Antes de comprar, mira si te alcanza para llegar a fin de mes. Descuenta tus gastos, los pagos que faltan y tu ahorro.",
  correo: "mealcanza.app@gmail.com",
  /** Nombre completo del responsable del tratamiento de datos. PENDIENTE: sin esto no se puede publicar. */
  responsable: null as string | null,
  // Cambiar la versión obliga a todas las cuentas a aceptarla de nuevo en /bienvenida.
  privacidad: { version: "borrador-2026-12-28-cuentas", fecha: "28 de diciembre de 2026", revisadaPorAbogado: false },
  diasDePrueba: 14,
} as const;

/** En centavos de dólar. */
export const precios = { mensual: 299, anual: 1499 } as const;

export const ahorroAnual = Math.floor((1 - precios.anual / (precios.mensual * 12)) * 100);

/** URL pública sin barra final. Sin dominio todavía: en local usa localhost. */
export const urlSitio = (process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || "http://localhost:3000").replace(/\/+$/, "");

/** Solo se deja indexar cuando hay un dominio propio configurado y es la publicación principal. */
export const indexable = Boolean(process.env.NEXT_PUBLIC_SITE_URL) && (!process.env.CONTEXT || process.env.CONTEXT === "production");
