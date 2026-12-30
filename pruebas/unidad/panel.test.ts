import { describe, expect, it } from "vitest";
import { desglosar } from "@/lib/calculo/me-alcanza";
import { armarMes, type Datos } from "@/lib/panel";

const mov = (tipo: "gasto" | "ingreso", monto: number, fecha: string, fijo_id: string | null = null) =>
  ({ id: fecha + monto, tipo, monto, categoria: "x", nota: "", fecha, fijo_id });

describe("armarMes", () => {
  const datos: Datos = {
    sueldo: 60000, meta_ahorro: 5000, metas: [],
    movimientos: [mov("gasto", 17700, "2026-12-05"), mov("gasto", 9999, "2026-11-05"), mov("ingreso", 1000, "2026-12-01")],
    fijos: [{ id: "f", nombre: "Internet", monto: 2500, dia: 5, desde: "2026-11-01" }],
    aportes: [{ id: "a", meta_id: null, monto: 3000, fecha: "2026-12-02" }, { id: "b", meta_id: null, monto: 7000, fecha: "2026-10-02" }],
  };
  it("usa solo el mes actual y suma lo atrasado", () => {
    const m = armarMes(datos, "2026-12-28");
    expect(m).toMatchObject({ ingresos: 1000, gastado: 17700, pendientes: { delMes: 2500, vencidos: 2500 }, ahorradoEsteMes: 3000, ahorroTotal: 10000 });
    expect(desglosar(m).libre).toBe(60000 - 17700 - 5000 - 5000);
  });
  it("un pago del fijo cubre primero el atraso", () => {
    const pagado = { ...datos, movimientos: [mov("gasto", 2500, "2026-12-06", "f")] };
    expect(armarMes(pagado, "2026-12-28").pendientes).toEqual({ delMes: 2500, vencidos: 0 });
  });
});
