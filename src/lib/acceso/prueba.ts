import { ZONA } from "@/lib/calculo/fechas";

const formato = new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "long", timeZone: ZONA });

/** "Te quedan 14 días de Pro (hasta el 11 de enero)". null si la prueba ya terminó. */
export function textoPrueba(hasta: string, ahora: number = Date.now()): { dias: number; fecha: string } | null {
  const fin = new Date(hasta).getTime();
  if (!(fin > ahora)) return null;
  return { dias: Math.ceil((fin - ahora) / 86_400_000), fecha: formato.format(fin) };
}
