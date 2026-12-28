/** Todo el dinero se maneja en centavos enteros: así 0.1 + 0.2 nunca da 0.30000000000000004. */
export type Centavos = number;

export const MAXIMO: Centavos = 999_999_999; // $9,999,999.99

/**
 * Convierte lo que la persona escribe en centavos. Acepta "1500", "1,500.50", "1.500,50" y "$12,5".
 * Devuelve null si no es un monto válido (vacío, negativo, texto o demasiado grande).
 */
export function leerMonto(texto: string): Centavos | null {
  const limpio = texto.trim().replace(/^(US)?\$\s*/i, "").replace(/\s/g, "");
  if (!/^\d[\d.,]*$/.test(limpio)) return null;

  const separadores = limpio.replace(/\d/g, "");
  const ultimo = Math.max(limpio.lastIndexOf(","), limpio.lastIndexOf("."));
  let entero = limpio;
  let decimales = "";

  if (separadores) {
    const cola = limpio.slice(ultimo + 1);
    const mezcla = separadores.includes(",") && separadores.includes(".");
    // Hay decimales si el último separador deja 1 o 2 cifras, o si es distinto de los de miles.
    if (cola.length <= 2 && (separadores.length === 1 || mezcla)) {
      entero = limpio.slice(0, ultimo);
      decimales = cola;
    }
    const miles = entero.replace(/\d/g, "");
    if (miles) {
      const uniforme = new Set(miles).size === 1;
      const chocaConDecimal = decimales !== "" && miles.includes(limpio[ultimo] ?? "");
      if (!uniforme || chocaConDecimal || !/^[1-9]\d{0,2}([.,]\d{3})+$/.test(entero)) return null;
    }
  }

  const centavos = Number(entero.replace(/[.,]/g, "")) * 100 + Number(decimales.padEnd(2, "0") || 0);
  return Number.isSafeInteger(centavos) && centavos <= MAXIMO ? centavos : null;
}

/** "$1,250.50"; sin decimales cuando es un valor exacto: "$308". */
export function dinero(centavos: Centavos): string {
  const abs = Math.abs(Math.round(centavos));
  const entero = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const resto = abs % 100;
  return `${centavos < 0 ? "−" : ""}$${entero}${resto ? "." + String(resto).padStart(2, "0") : ""}`;
}
