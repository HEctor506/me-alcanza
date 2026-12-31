import type { Mes } from "@/lib/calculo/me-alcanza";
import { pagosPendientes, type Compromiso } from "@/lib/calculo/pendientes";

export const CATEGORIAS = {
  gasto: ["Comida", "Transporte", "Supermercado", "Servicios", "Vivienda", "Salud", "Educación", "Entretenimiento", "Compras", "Gasto fijo", "Otros"],
  ingreso: ["Sueldo", "Freelance", "Ventas", "Reembolso", "Otros"],
} as const;

export type Movimiento = {
  id: string; tipo: "gasto" | "ingreso"; monto: number; categoria: string; nota: string; fecha: string;
  fijo_id: string | null; deuda_id?: string | null; cobro_id?: string | null;
};
export type Fijo = { id: string; nombre: string; monto: number; dia: number; desde: string };
export type Meta = { id: string; nombre: string; objetivo: number };
export type Deuda = { id: string; nombre: string; cuota: number; cuotas: number; pagadas_antes: number; dia: number; desde: string };
export type Cobro = { id: string; persona: string; monto: number; nota: string; fecha: string; cobrado_en: string | null };
export type Aporte = { id: string; meta_id: string | null; monto: number; fecha: string };
export type Datos = {
  sueldo: number; meta_ahorro: number;
  movimientos: Movimiento[]; fijos: Fijo[]; metas: Meta[];
  aportes: Aporte[];
  deudas?: Deuda[]; cobros?: Cobro[];
};

const suma = (l: { monto: number }[]) => l.reduce((a, x) => a + x.monto, 0);

/** Convierte lo guardado en los números que usa "¿Me alcanza?" para el mes de `hoy`. */
export function armarMes(d: Datos, hoy: string): Mes {
  const mes = hoy.slice(0, 7);
  const delMes = d.movimientos.filter((m) => m.fecha.startsWith(mes));
  // Lo que te devuelven (cobros) no es sueldo: se suma aparte en vez de quedar dentro del sueldo esperado.
  const cobrado = suma(delMes.filter((m) => m.tipo === "ingreso" && m.cobro_id));
  const otros = suma(delMes.filter((m) => m.tipo === "ingreso" && !m.cobro_id));
  return {
    ingresos: otros + cobrado,
    sueldo: d.sueldo + cobrado,
    gastado: suma(delMes.filter((m) => m.tipo === "gasto")),
    pendientes: pagosPendientes(compromisos(d), pagosDe(d), hoy),
    metaAhorro: d.meta_ahorro,
    ahorradoEsteMes: suma(d.aportes.filter((a) => a.fecha.startsWith(mes))),
    ahorroTotal: Math.max(0, suma(d.aportes)),
  };
}

/** Gastos fijos y deudas en cuotas: lo que hay que pagar cada mes. */
export function compromisos(d: Datos): Compromiso[] {
  return [
    ...d.fijos.map((f) => ({ id: f.id, monto: f.monto, desde: f.desde })),
    ...(d.deudas ?? []).map((x) => ({ id: x.id, monto: x.cuota, desde: x.desde, cuotas: { total: x.cuotas, pagadasAntes: x.pagadas_antes } })),
  ];
}

const pagosDe = (d: Datos) =>
  d.movimientos.flatMap((m) => {
    const id = m.fijo_id ?? m.deuda_id;
    return id ? [{ compromisoId: id, fecha: m.fecha }] : [];
  });

/** Lo que falta pagar de un gasto fijo o una deuda, este mes y atrasado. */
export function pendienteDe(d: Datos, id: string, hoy: string) {
  return pagosPendientes(compromisos(d).filter((c) => c.id === id), pagosDe(d), hoy);
}

/** Cuotas que quedan de una deuda (contando las pagadas antes de anotarla). */
export function cuotasRestantes(d: Datos, x: Deuda): number {
  return Math.max(0, x.cuotas - x.pagadas_antes - d.movimientos.filter((m) => m.deuda_id === x.id).length);
}

/** Lo guardado en cada meta. */
export const guardadoEn = (d: Datos, metaId: string) => d.aportes.filter((a) => a.meta_id === metaId).reduce((a, x) => a + x.monto, 0);

/** En Gratis solo la meta más antigua se puede usar; las demás quedan en solo lectura. */
export const metaEditable = (d: Datos, metaId: string, pro: boolean) => pro || d.metas[0]?.id === metaId;

/** Días del mes `AAAA-MM` en que vence un gasto fijo o una cuota (el día 31 cae el último día en meses cortos). */
export function vencimientos(d: Datos, mes: string): Map<number, string[]> {
  const [anio, m] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(anio!, m!, 0)).getUTCDate();
  const r = new Map<number, string[]>();
  const poner = (dia: number, nombre: string, desde: string) => {
    if (desde.slice(0, 7) > mes) return;
    const n = Math.min(dia, ultimo);
    r.set(n, [...(r.get(n) ?? []), nombre]);
  };
  for (const f of d.fijos) poner(f.dia, f.nombre, f.desde);
  for (const x of d.deudas ?? []) if (cuotasRestantes(d, x) > 0) poner(x.dia, x.nombre, x.desde);
  return r;
}
