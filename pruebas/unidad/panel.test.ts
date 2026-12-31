import { describe, expect, it } from "vitest";
import { desglosar } from "@/lib/calculo/me-alcanza";
import {
  acumuladoMeta, alcanza, armarMes, avanceMeta, compromisosDelMes, corto, cuotasRestantes, datosDeEjemplo, deudaEnMes, estadoPago,
  filasTabla, fondoGeneral, hace, mensajeAhorro, metaEditable, moverMes, ordenarFilas, plata, racha, resumenMes, ritmo, vencimientos,
  type Datos, type Movimiento,
} from "@/lib/panel";

let n = 0;
const mov = (tipo: "gasto" | "ingreso", monto: number, fecha: string, extra: Partial<Movimiento> = {}): Movimiento =>
  ({ id: `m${n++}`, tipo, monto, categoria: "Comida", nota: "", fecha, hora: "10:00", fijo_id: null, deuda_id: null, cobro_id: null, ...extra });
const vacio: Datos = { sueldo: 0, meta_ahorro: 0, ahorro_ideal: 0, moneda: "USD", listo: true, movimientos: [], fijos: [], deudas: [], cobros: [], metas: [], aportes: [] };

describe("formato como la referencia", () => {
  it("dinero en es-EC, sin decimales si es exacto y con signo opcional", () => {
    expect(plata(60000)).toBe("$600");
    expect(plata(571)).toBe("$5,71");
    expect(plata(123456789)).toBe("$1.234.567,89");
    expect(plata(-4200, "USD", true)).toBe("−$42");
    expect(plata(-4200)).toBe("$42");
    expect(plata(2500040, "CRC")).toBe("₡25.000");
  });
  it("montos cortos del calendario", () => {
    expect([corto(17700), corto(1250000), corto(250000000)]).toEqual(["177", "13k", "2.5M"]);
  });
  it("meses y días desde que te deben", () => {
    expect([moverMes("2026-12", 1), moverMes("2026-01", -1)]).toEqual(["2027-01", "2025-12"]);
    expect([hace("2026-12-31", "2026-12-31"), hace("2026-12-30", "2026-12-31"), hace("2026-12-01", "2026-12-31")]).toEqual(["hoy", "hace 1 día", "hace 30 días"]);
  });
});

describe("¿Me alcanza? (con los datos de ejemplo de la referencia)", () => {
  const hoy = "2026-12-20";
  const ejemplo = datosDeEjemplo(hoy, "09:00");
  it("descuenta gastos, pagos pendientes y el ahorro mínimo del mes", () => {
    // 600 − 177 gastado − 25 internet − 40 cuota − 50 de ahorro mínimo (30 ya guardados + 20 por apartar) = 308.
    expect(alcanza(ejemplo, 10000, hoy).libre).toBe(30800);
    expect(alcanza(ejemplo, 10000, hoy).alcance).toMatchObject({ color: "teal", titulo: "Sí te alcanza" });
    expect(alcanza(ejemplo, 10000, hoy).alcance.texto).toBe("Te quedarían $208 libres, unos $17,33 por día hasta fin de mes.");
  });
  it("solo tocando el ahorro, o todavía no, y cuántos meses para juntarlo", () => {
    expect(alcanza(ejemplo, 33000, hoy).alcance).toEqual({ color: "yel", titulo: "Solo tocando tu ahorro", texto: "Te faltan $22 de plata libre. Guardando $50 al mes, lo juntas en 1 mes." });
    expect(alcanza(ejemplo, 50000, hoy).alcance).toEqual({ color: "red", titulo: "Todavía no", texto: "Te faltan $192. Guardando $50 al mes, lo juntas en 4 meses." });
  });
  it("sin sueldo ni ingresos falta un dato", () => {
    expect(alcanza(vacio, 100, hoy).alcance).toMatchObject({ titulo: "Me falta un dato", texto: "Registra un ingreso o pon tu sueldo en Ajustes." });
  });
  it("sin ahorro mínimo puesto usa 50, como la referencia", () => {
    expect(armarMes({ ...vacio, sueldo: 60000 }, hoy).metaAhorro).toBe(5000);
    expect(desglosar(armarMes({ ...vacio, sueldo: 60000 }, hoy)).libre).toBe(55000);
  });
  it("lo cobrado de «Me deben» es un ingreso más: no se suma al sueldo", () => {
    const d = { ...vacio, sueldo: 60000, meta_ahorro: 1, movimientos: [mov("ingreso", 2000, "2026-12-15", { cobro_id: "c" })] };
    expect(desglosar(armarMes(d, hoy)).base).toBe(60000);
    const mas = { ...d, movimientos: [...d.movimientos, mov("ingreso", 61000, "2026-12-01")] };
    expect(desglosar(armarMes(mas, hoy)).base).toBe(63000);
  });
  it("sigue contando lo atrasado de meses anteriores (corrección de la fase 1)", () => {
    const d = { ...vacio, sueldo: 60000, fijos: [{ id: "f", nombre: "Internet", monto: 2500, dia: 5, desde: "2026-11-01", categoria: "Servicios" }] };
    expect(armarMes(d, hoy).pendientes).toEqual({ delMes: 2500, vencidos: 2500 });
  });
});

describe("compromisos del mes", () => {
  const d: Datos = {
    ...vacio, sueldo: 60000,
    fijos: [{ id: "f", nombre: "Internet", monto: 2500, dia: 31, desde: "2026-11-01", categoria: "Servicios" }],
    deudas: [
      { id: "d", nombre: "Celular", tipo: "cuotas", cuota: 3000, cuotas: 3, pagadas_antes: 1, dia: 10, desde: "2026-12-01" },
      { id: "p", nombre: "Préstamo", tipo: "fija", cuota: 4000, cuotas: 0, pagadas_antes: 0, dia: 15, desde: "2026-12-01" },
    ],
    cobros: [{ id: "c", persona: "Pedro", monto: 2000, nota: "", fecha: "2026-12-01", cobrado_en: null }],
  };
  it("por pagar, ya pagado y te deben", () => {
    expect(compromisosDelMes(d, "2026-12")).toEqual({ pendiente: 9500, pagado: 0, teDeben: 2000 });
    const pagado = { ...d, movimientos: [mov("gasto", 3000, "2026-12-10", { deuda_id: "d" })] };
    expect(compromisosDelMes(pagado, "2026-12")).toEqual({ pendiente: 6500, pagado: 3000, teDeben: 2000 });
    expect(compromisosDelMes(d, "2026-10").pendiente).toBe(0); // nada antes de anotarlo
  });
  it("una deuda en cuotas termina; la fija sigue cada mes", () => {
    const fin = { ...d, movimientos: ["2026-12-10", "2027-01-10"].map((f) => mov("gasto", 3000, f, { deuda_id: "d" })) };
    expect(cuotasRestantes(fin, d.deudas[0]!)).toBe(0);
    expect(deudaEnMes(fin, d.deudas[0]!, "2027-01")).toBe(true); // ese mes todavía tocaba
    expect(deudaEnMes(fin, d.deudas[0]!, "2027-02")).toBe(false);
    expect(deudaEnMes(fin, d.deudas[1]!, "2030-05")).toBe(true);
    expect(vencimientos(fin, "2027-02").get(10)).toBeUndefined();
  });
  it("vencimientos: el 31 cae el último día; lo pagado ese mes ya no vence", () => {
    expect(vencimientos(d, "2027-02").get(28)).toEqual(["Internet"]);
    expect(vencimientos(d, "2026-12").get(10)).toEqual(["Celular"]);
    const pagado = { ...d, movimientos: [mov("gasto", 2500, "2026-12-02", { fijo_id: "f" })] };
    expect(vencimientos(pagado, "2026-12").get(31)).toBeUndefined();
  });
  it("estado de cada pago como en la referencia", () => {
    const hoy = "2026-12-20";
    expect(estadoPago(5, true, "2026-12", hoy)).toEqual({ t: "Pagado", c: "ok" });
    expect(estadoPago(5, false, "2026-11", hoy)).toEqual({ t: "No se pagó", c: "bad" });
    expect(estadoPago(5, false, "2027-01", hoy)).toEqual({ t: "Vence el día 5", c: "" });
    expect(estadoPago(19, false, "2026-12", hoy)).toEqual({ t: "Vencido hace 1 día", c: "bad" });
    expect(estadoPago(20, false, "2026-12", hoy)).toEqual({ t: "Vence hoy", c: "warn" });
    expect(estadoPago(23, false, "2026-12", hoy)).toEqual({ t: "Vence en 3 días", c: "warn" });
    expect(estadoPago(31, false, "2026-12", hoy)).toEqual({ t: "Vence el día 31", c: "" });
  });
});

describe("resumen del mes", () => {
  it("entró, salió, promedio por día y qué parte se usó", () => {
    const d = { ...vacio, sueldo: 60000, movimientos: [mov("gasto", 17700, "2026-12-05"), mov("ingreso", 10000, "2026-12-01"), mov("gasto", 999, "2026-11-30")] };
    expect(resumenMes(d, "2026-12", "2026-12-10")).toMatchObject({ i: 10000, g: 17700, balance: -7700, promedio: 1770, base: 60000, deSueldo: true });
    expect(resumenMes(d, "2026-11", "2026-12-10").promedio).toBe(33); // 9.99 / 30 días
    expect(resumenMes(d, "2027-01", "2026-12-10").promedio).toBe(0);
  });
});

describe("ahorros y metas", () => {
  const hoy = "2026-12-20";
  const d: Datos = {
    ...vacio, meta_ahorro: 5000,
    metas: [{ id: "a", nombre: "Viaje", objetivo: 50000, nota: "" }, { id: "b", nombre: "Laptop", objetivo: 10000, nota: "" }],
    aportes: [
      { id: "1", meta_id: null, monto: 6000, nota: "", fecha: "2026-10-03", hora: "10:00" },
      { id: "2", meta_id: "a", monto: 4000, nota: "", fecha: "2026-11-03", hora: "10:00" },
      { id: "3", meta_id: "b", monto: 5000, nota: "", fecha: "2026-12-03", hora: "10:00" },
    ],
  };
  it("lo general cuenta para todas las metas; lo de una meta, solo para esa", () => {
    expect(fondoGeneral(d)).toBe(6000);
    expect([acumuladoMeta(d, "a"), acumuladoMeta(d, "b")]).toEqual([10000, 11000]);
    expect(fondoGeneral({ ...d, metas: [d.metas[1]!] })).toBe(10000); // meta borrada: su ahorro pasa al general
  });
  it("ritmo, racha y cuándo llegas a la meta", () => {
    expect(ritmo(d, hoy)).toBe(5000);
    expect(racha(d, hoy)).toBe(1); // noviembre no llegó al mínimo
    expect(avanceMeta(d, d.metas[0]!, hoy)).toMatchObject({ acum: 10000, p: 20, falta: 40000, meses: 8, llega: "2027-08", ok: false });
    expect(avanceMeta(d, d.metas[1]!, hoy).ok).toBe(true);
  });
  it("mensaje del mes según el mínimo y el ideal", () => {
    expect(mensajeAhorro(d, hoy)).toBe("¡Cumpliste el mínimo! Con $50 más llegas a tu ideal.");
    expect(mensajeAhorro({ ...d, aportes: [] }, hoy)).toBe("Aún no ahorras este mes. Con $50 cumples el mínimo; quedan 11 días.");
  });
  it("en Gratis solo la primera meta es editable", () => {
    expect([metaEditable(d, "a", false), metaEditable(d, "b", false), metaEditable(d, "b", true)]).toEqual([true, false, true]);
  });
});

describe("tabla del mes", () => {
  const d: Datos = {
    ...vacio,
    movimientos: [mov("gasto", 3000, "2026-12-10", { deuda_id: "d", categoria: "Deudas" }), mov("ingreso", 2000, "2026-12-11", { cobro_id: "c", categoria: "Cobro de deuda" }), mov("gasto", 500, "2026-12-12")],
    deudas: [{ id: "x", nombre: "Tarjeta", tipo: "cuotas", cuota: 4000, cuotas: 6, pagadas_antes: 2, dia: 15, desde: "2026-12-01" }],
    cobros: [{ id: "c2", persona: "Ana", monto: 1500, nota: "taxi", fecha: "2026-10-01", cobrado_en: null }],
  };
  it("pagos e ingresos, deudas con lo pendiente y por cobrar", () => {
    expect(filasTabla(d, "2026-12", "").map((f) => f.tipo)).toEqual(["Pago", "Ingreso", "Pago"]);
    expect(filasTabla(d, "2026-12", "deuda").map((f) => [f.tipo, f.categoria])).toEqual([["Pagado", "Deudas"], ["Pendiente", "Cuota 3 de 6"]]);
    expect(filasTabla(d, "2026-12", "cxc").map((f) => [f.tipo, f.categoria])).toEqual([["Cobrado", "Cobro de deuda"], ["Por cobrar", "Te debe Ana"]]);
  });
  it("ordena por columna y, si empatan, de más nuevo a más viejo", () => {
    const f = filasTabla(d, "2026-12", "");
    expect(ordenarFilas(f, { k: "monto", d: -1 }).map((x) => x.monto)).toEqual([3000, 2000, 500]);
    expect(ordenarFilas(f, { k: "fecha", d: -1 }).map((x) => x.fecha)).toEqual(["2026-12-12", "2026-12-11", "2026-12-10"]);
  });
});
