import { describe, expect, it } from "vitest";
import { diasRestantes, hoyEnEcuador, indiceMes } from "@/lib/calculo/fechas";
import { desglosar, meAlcanza, type Mes } from "@/lib/calculo/me-alcanza";
import { pagosPendientes, type Compromiso } from "@/lib/calculo/pendientes";

const $ = (dolares: number) => Math.round(dolares * 100);
const mes = (cambios: Partial<Mes> = {}): Mes => ({
  ingresos: $(600), sueldo: $(600), gastado: 0, pendientes: { delMes: 0, vencidos: 0 },
  metaAhorro: 0, ahorradoEsteMes: 0, ahorroTotal: 0, ...cambios,
});

describe("error 1: lo ya ahorrado este mes no se descontaba", () => {
  const ejemplo = mes({ gastado: $(177), pendientes: { delMes: $(65), vencidos: 0 }, metaAhorro: $(50), ahorradoEsteMes: $(30), ahorroTotal: $(30) });

  it("con los datos de ejemplo de la app quedan $308 libres, no $338", () => {
    expect(desglosar(ejemplo).libre).toBe($(308));
  });
  it("ahorrar nunca aumenta lo libre", () => {
    let anterior = Infinity;
    for (const a of [0, 10, 30, 50, 80, 200]) {
      const { libre } = desglosar(mes({ metaAhorro: $(50), ahorradoEsteMes: $(a), ahorroTotal: $(a) }));
      expect(libre).toBeLessThanOrEqual(anterior);
      anterior = libre;
    }
  });
  it("si se ahorra más que la meta, se descuenta todo lo ahorrado", () => {
    expect(desglosar(mes({ metaAhorro: $(50), ahorradoEsteMes: $(80), ahorroTotal: $(80) })).libre).toBe($(520));
  });
});

describe("error 2: se ignoraba el saldo negativo", () => {
  const enRojo = mes({ gastado: $(700) });
  it("con −$100, para comprar algo de $50 faltan $150", () => {
    expect(meAlcanza($(50), enRojo, 10)).toEqual({ estado: "no_alcanza", libre: $(-100), falta: $(150), meses: null });
  });
  it("los meses para juntarlo cuentan ese hueco", () => {
    // 600 − 650 − 50 de ahorro = −100 libres; faltan 150, a 50 por mes son 3 meses.
    expect(meAlcanza($(50), mes({ gastado: $(650), metaAhorro: $(50) }), 10)).toMatchObject({ falta: $(150), meses: 3 });
  });
});

describe("error 3: no contaban los pagos vencidos de meses anteriores", () => {
  const internet: Compromiso = { id: "internet", monto: $(25), desde: "2026-10-03" };
  const celular: Compromiso = { id: "celular", monto: $(40), desde: "2026-10-01", cuotas: { total: 6, pagadasAntes: 0 } };
  const hoy = "2026-12-28";

  it("suma lo atrasado además de lo de este mes", () => {
    expect(pagosPendientes([internet], [], hoy)).toEqual({ delMes: $(25), vencidos: $(50) });
  });
  it("lo atrasado cambia la respuesta de sí a no", () => {
    const con = (vencidos: number) => mes({ gastado: $(500), pendientes: { delMes: $(25), vencidos } });
    expect(meAlcanza($(60), con(0), 4).estado).toBe("alcanza");
    expect(meAlcanza($(60), con($(50)), 4).estado).toBe("no_alcanza");
  });
  it("un pago cubre primero lo más antiguo", () => {
    const pago = { compromisoId: "internet", fecha: "2026-12-10" };
    expect(pagosPendientes([internet], [pago], hoy)).toEqual({ delMes: $(25), vencidos: $(25) });
    expect(pagosPendientes([internet], [pago, pago, pago], hoy)).toEqual({ delMes: 0, vencidos: 0 });
  });
  it("un pago doble no esconde el pago del mes siguiente", () => {
    const pagos = ["2026-10-03", "2026-11-03", "2026-11-03"].map((fecha) => ({ compromisoId: "internet", fecha }));
    expect(pagosPendientes([internet], pagos, hoy)).toEqual({ delMes: $(25), vencidos: 0 });
  });
  it("las cuotas nunca superan las que faltan", () => {
    expect(pagosPendientes([celular], [], hoy)).toEqual({ delMes: $(40), vencidos: $(80) });
    const casiPagada = { ...celular, cuotas: { total: 6, pagadasAntes: 5 } };
    expect(pagosPendientes([casiPagada], [], hoy)).toEqual({ delMes: 0, vencidos: $(40) });
    const pagada = { ...celular, cuotas: { total: 6, pagadasAntes: 6 } };
    expect(pagosPendientes([pagada], [], hoy)).toEqual({ delMes: 0, vencidos: 0 });
  });
  it("una deuda termina con su última cuota y lo futuro no cuenta", () => {
    const dosCuotas = { ...celular, cuotas: { total: 2, pagadasAntes: 0 } };
    const pagos = ["2026-10-05", "2026-11-05"].map((fecha) => ({ compromisoId: "celular", fecha }));
    expect(pagosPendientes([dosCuotas], pagos, hoy)).toEqual({ delMes: 0, vencidos: 0 });
    expect(pagosPendientes([{ ...internet, desde: "2027-01-01" }], [], hoy)).toEqual({ delMes: 0, vencidos: 0 });
  });
  it("los pagos de otro compromiso no cuentan", () => {
    expect(pagosPendientes([internet], [{ compromisoId: "otro", fecha: hoy }], hoy).delMes).toBe($(25));
  });
});

describe("error 4: un ahorro de $0 se convertía en $50", () => {
  it("con meta $0 no se aparta nada", () => {
    expect(desglosar(mes({ metaAhorro: 0 }))).toMatchObject({ ahorro: 0, libre: $(600) });
    expect(meAlcanza($(600), mes(), 5).estado).toBe("alcanza");
  });
  it("sin ahorro mensual no se promete en cuántos meses lo junta", () => {
    expect(meAlcanza($(700), mes(), 5)).toMatchObject({ estado: "no_alcanza", falta: $(100), meses: null });
  });
});

describe("respuestas", () => {
  it("alcanza justo hasta el último centavo", () => {
    expect(meAlcanza($(600), mes(), 5)).toMatchObject({ estado: "alcanza", queda: 0, porDia: 0 });
    expect(meAlcanza($(600) + 1, mes(), 5).estado).toBe("no_alcanza");
  });
  it("reparte lo que queda por día sin redondear hacia arriba", () => {
    expect(meAlcanza($(500), mes(), 3)).toMatchObject({ queda: 10000, porDia: 3333 });
  });
  it("avisa cuando solo alcanza tocando el ahorro, y no más allá", () => {
    const m = mes({ gastado: $(500), metaAhorro: $(50), ahorradoEsteMes: $(20), ahorroTotal: $(120) });
    // Libre: 50. Tocando el ahorro: 50 + 30 por apartar + 120 guardados = 200.
    expect(meAlcanza($(200), m, 5)).toMatchObject({ estado: "con_ahorro", falta: $(150), meses: 3 });
    expect(meAlcanza($(200) + 1, m, 5).estado).toBe("no_alcanza");
  });
  it("retirar ahorro no cambia lo que hay que apartar", () => {
    expect(desglosar(mes({ metaAhorro: $(50), ahorradoEsteMes: $(-40), ahorroTotal: $(60) })).libre).toBe($(550));
  });
  it("usa el sueldo hasta que entra más que eso", () => {
    expect(desglosar(mes({ ingresos: 0 })).base).toBe($(600));
    expect(desglosar(mes({ ingresos: $(750) })).base).toBe($(750));
  });
  it("sin ingresos pide el dato; un precio inválido es un error", () => {
    expect(meAlcanza($(10), mes({ ingresos: 0, sueldo: 0 }), 5)).toEqual({ estado: "sin_datos" });
    for (const p of [0, -1, 1.5, NaN]) expect(() => meAlcanza(p, mes(), 5)).toThrow(RangeError);
  });
});

describe("fechas de Ecuador", () => {
  it("a las 11 p. m. del 31 en Ecuador todavía es 31, aunque en UTC sea otro mes", () => {
    expect(hoyEnEcuador(new Date("2027-01-01T04:00:00Z"))).toBe("2026-12-31");
  });
  it("cuenta los días que quedan incluyendo hoy", () => {
    expect(diasRestantes("2026-12-31")).toBe(1);
    expect(diasRestantes("2026-12-28")).toBe(4);
    expect(diasRestantes("2028-02-01")).toBe(29);
  });
  it("los meses son consecutivos al cambiar de año", () => {
    expect(indiceMes("2027-01-01") - indiceMes("2026-12-31")).toBe(1);
  });
});
