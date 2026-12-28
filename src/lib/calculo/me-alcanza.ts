import type { Centavos } from "@/lib/dinero";
import type { Pendientes } from "./pendientes";

export type Mes = {
  /** Lo que ya entró este mes. */
  ingresos: Centavos;
  /** Sueldo esperado; se usa mientras no haya entrado más que eso. */
  sueldo: Centavos;
  gastado: Centavos;
  pendientes: Pendientes;
  /** Lo que la persona quiere guardar al mes. Puede ser 0. */
  metaAhorro: Centavos;
  /** Ahorros menos retiros de este mes (negativo si retiró más de lo que guardó). */
  ahorradoEsteMes: Centavos;
  /** Todo lo que tiene ahorrado, incluido lo de este mes. */
  ahorroTotal: Centavos;
};

export type Desglose = {
  base: Centavos;
  gastado: Centavos;
  porPagar: Centavos;
  /** Lo que se aparta para ahorro: lo ya guardado o la meta del mes, lo que sea mayor. */
  ahorro: Centavos;
  /** Lo que queda para gastar. Es negativo si el mes ya está comprometido de más. */
  libre: Centavos;
};

export type Respuesta =
  | { estado: "sin_datos" }
  | { estado: "alcanza"; libre: Centavos; queda: Centavos; porDia: Centavos }
  | { estado: "con_ahorro"; libre: Centavos; falta: Centavos; meses: number | null }
  | { estado: "no_alcanza"; libre: Centavos; falta: Centavos; meses: number | null };

export function desglosar(m: Mes): Desglose {
  const base = Math.max(m.ingresos, m.sueldo);
  const porPagar = m.pendientes.delMes + m.pendientes.vencidos;
  const ahorro = Math.max(m.metaAhorro, m.ahorradoEsteMes);
  return { base, gastado: m.gastado, porPagar, ahorro, libre: base - m.gastado - porPagar - ahorro };
}

export function meAlcanza(precio: Centavos, m: Mes, diasDelMes: number): Respuesta {
  if (!Number.isSafeInteger(precio) || precio <= 0) throw new RangeError("El precio debe ser mayor que cero");

  const { base, ahorro, libre } = desglosar(m);
  if (base <= 0) return { estado: "sin_datos" };

  if (precio <= libre) {
    const queda = libre - precio;
    return { estado: "alcanza", libre, queda, porDia: Math.floor(queda / Math.max(1, diasDelMes)) };
  }

  const falta = precio - libre;
  const meses = m.metaAhorro > 0 ? Math.ceil(falta / m.metaAhorro) : null;
  // Tocando el ahorro se dispone de lo ya guardado más lo que aún no se aparta este mes.
  const porApartar = ahorro - m.ahorradoEsteMes;
  const estado = precio <= libre + porApartar + m.ahorroTotal ? "con_ahorro" : "no_alcanza";
  return { estado, libre, falta, meses };
}
