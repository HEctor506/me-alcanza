import type { Centavos } from "@/lib/dinero";
import { indiceMes } from "./fechas";

/** Algo que se paga cada mes: un gasto fijo (sin `cuotas`) o una deuda en cuotas. */
export type Compromiso = {
  id: string;
  monto: Centavos;
  /** Primer mes en que cuenta. */
  desde: string;
  cuotas?: { total: number; pagadasAntes: number };
};

export type Pago = { compromisoId: string; fecha: string };

export type Pendientes = { delMes: Centavos; vencidos: Centavos };

/**
 * Lo que falta pagar: este mes y lo atrasado de meses anteriores.
 * Un pago cubre primero lo más antiguo. Un pago extra no adelanta el mes siguiente
 * (así un registro doble por error no esconde un pago), pero sí reduce las cuotas que quedan.
 */
export function pagosPendientes(compromisos: Compromiso[], pagos: Pago[], hoy: string): Pendientes {
  const actual = indiceMes(hoy);
  let delMes = 0;
  let vencidos = 0;

  for (const c of compromisos) {
    const pagosPorMes = new Map<number, number>();
    for (const p of pagos) {
      if (p.compromisoId !== c.id) continue;
      const m = indiceMes(p.fecha);
      pagosPorMes.set(m, (pagosPorMes.get(m) ?? 0) + 1);
    }

    let faltanEnTotal = c.cuotas ? Math.max(0, c.cuotas.total - c.cuotas.pagadasAntes) : Infinity;
    let atrasadas = 0;
    let deEsteMes = 0;

    for (let mes = indiceMes(c.desde); mes <= actual; mes++) {
      atrasadas += deEsteMes;
      deEsteMes = faltanEnTotal > atrasadas ? 1 : 0;

      const pagadas = pagosPorMes.get(mes) ?? 0;
      faltanEnTotal = Math.max(0, faltanEnTotal - pagadas);
      const cubreAtrasadas = Math.min(atrasadas, pagadas);
      atrasadas -= cubreAtrasadas;
      deEsteMes = Math.max(0, deEsteMes - (pagadas - cubreAtrasadas));
    }

    delMes += deEsteMes * c.monto;
    vencidos += atrasadas * c.monto;
  }
  return { delMes, vencidos };
}
