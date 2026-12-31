import { describe, expect, it } from "vitest";
import { desglosar } from "@/lib/calculo/me-alcanza";
import { armarMes, cuotasRestantes, metaEditable, vencimientos, type Datos } from "@/lib/panel";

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

describe("deudas y vencimientos (fase 4)", () => {
  const base: Datos = {
    sueldo: 60000, meta_ahorro: 0, metas: [{ id: "m1", nombre: "A", objetivo: 1 }, { id: "m2", nombre: "B", objetivo: 1 }],
    movimientos: [], aportes: [], fijos: [{ id: "f", nombre: "Internet", monto: 2500, dia: 31, desde: "2026-11-01" }],
    deudas: [{ id: "d", nombre: "Celular", cuota: 3000, cuotas: 3, pagadas_antes: 1, dia: 10, desde: "2026-12-01" }],
  };
  it("la cuota de la deuda cuenta como pendiente y deja de contar al pagarse", () => {
    expect(armarMes(base, "2026-12-15").pendientes).toEqual({ delMes: 5500, vencidos: 2500 });
    const pagada = { ...base, movimientos: [mov("gasto", 3000, "2026-12-11", null), { ...mov("gasto", 3000, "2026-12-11"), deuda_id: "d" }] };
    expect(armarMes(pagada, "2026-12-15").pendientes.delMes).toBe(2500);
    expect(cuotasRestantes(pagada, base.deudas![0]!)).toBe(1);
  });
  it("una deuda terminada no vence más", () => {
    const fin = { ...base, movimientos: ["2026-12-10", "2027-01-10"].map((f) => ({ ...mov("gasto", 3000, f), deuda_id: "d" })) };
    expect(cuotasRestantes(fin, base.deudas![0]!)).toBe(0);
    expect(armarMes(fin, "2027-02-15").pendientes.delMes).toBe(2500);
    expect(vencimientos(fin, "2027-02").get(10)).toBeUndefined();
  });
  it("el día 31 vence el último día de febrero; nada antes de empezar", () => {
    expect(vencimientos(base, "2027-02").get(28)).toEqual(["Internet"]);
    expect(vencimientos(base, "2026-10").size).toBe(0);
    expect(vencimientos(base, "2026-12").get(10)).toEqual(["Celular"]);
  });
  it("en Gratis solo la primera meta es editable", () => {
    expect([metaEditable(base, "m1", false), metaEditable(base, "m2", false), metaEditable(base, "m2", true)]).toEqual([true, false, true]);
  });
});

describe("cobros en el cálculo", () => {
  const d: Datos = { sueldo: 60000, meta_ahorro: 0, metas: [], fijos: [], aportes: [], movimientos: [] };
  it("lo cobrado se suma al sueldo esperado; los demás ingresos lo reemplazan", () => {
    const conCobro = { ...d, movimientos: [{ ...mov("ingreso", 2000, "2026-12-15"), cobro_id: "c" }] };
    expect(desglosar(armarMes(conCobro, "2026-12-20")).base).toBe(62000);
    const conSueldo = { ...d, movimientos: [mov("ingreso", 61000, "2026-12-01"), { ...mov("ingreso", 2000, "2026-12-15"), cobro_id: "c" }] };
    expect(desglosar(armarMes(conSueldo, "2026-12-20")).base).toBe(63000);
    expect(desglosar(armarMes({ ...d, movimientos: [mov("ingreso", 2000, "2026-12-15")] }, "2026-12-20")).base).toBe(60000);
  });
});
