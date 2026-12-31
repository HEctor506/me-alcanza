/** Fechas de calendario "AAAA-MM-DD" en hora de Ecuador, sin depender de la zona del servidor. */
export const ZONA = "America/Guayaquil";

const formato = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });

export const hoyEnEcuador = (ahora: Date = new Date()): string => formato.format(ahora);

/** Número de mes corrido, para comparar y recorrer meses: 2026-12 → 24323. */
export function indiceMes(fecha: string): number {
  const [anio, mes] = fecha.split("-").map(Number);
  return anio! * 12 + mes! - 1;
}

/** Días que quedan en el mes, contando hoy. */
export function diasRestantes(hoy: string): number {
  const [anio, mes, dia] = hoy.split("-").map(Number);
  return new Date(Date.UTC(anio!, mes!, 0)).getUTCDate() - dia! + 1;
}

const formatoHora = new Intl.DateTimeFormat("en-GB", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

/** Hora "HH:MM:SS" en Ecuador. */
export const horaEnEcuador = (ahora: Date = new Date()): string => formatoHora.format(ahora);
