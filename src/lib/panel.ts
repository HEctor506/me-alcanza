import type { Mes } from "@/lib/calculo/me-alcanza";
import { pagosPendientes } from "@/lib/calculo/pendientes";

export const CATEGORIAS = {
  gasto: ["Comida", "Transporte", "Supermercado", "Servicios", "Vivienda", "Salud", "Educación", "Entretenimiento", "Compras", "Gasto fijo", "Otros"],
  ingreso: ["Sueldo", "Freelance", "Ventas", "Reembolso", "Otros"],
} as const;

export type Movimiento = { id: string; tipo: "gasto" | "ingreso"; monto: number; categoria: string; nota: string; fecha: string; fijo_id: string | null };
export type Fijo = { id: string; nombre: string; monto: number; dia: number; desde: string };
export type Meta = { id: string; nombre: string; objetivo: number };
export type Datos = {
  sueldo: number; meta_ahorro: number;
  movimientos: Movimiento[]; fijos: Fijo[]; metas: Meta[];
  aportes: { id: string; meta_id: string | null; monto: number; fecha: string }[];
};

const suma = (l: { monto: number }[]) => l.reduce((a, x) => a + x.monto, 0);

/** Convierte lo guardado en los números que usa "¿Me alcanza?" para el mes de `hoy`. */
export function armarMes(d: Datos, hoy: string): Mes {
  const mes = hoy.slice(0, 7);
  const delMes = d.movimientos.filter((m) => m.fecha.startsWith(mes));
  return {
    ingresos: suma(delMes.filter((m) => m.tipo === "ingreso")),
    sueldo: d.sueldo,
    gastado: suma(delMes.filter((m) => m.tipo === "gasto")),
    pendientes: pagosPendientes(d.fijos, d.movimientos.flatMap((m) => (m.fijo_id ? [{ compromisoId: m.fijo_id, fecha: m.fecha }] : [])), hoy),
    metaAhorro: d.meta_ahorro,
    ahorradoEsteMes: suma(d.aportes.filter((a) => a.fecha.startsWith(mes))),
    ahorroTotal: Math.max(0, suma(d.aportes)),
  };
}
