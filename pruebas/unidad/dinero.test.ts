import { describe, expect, it } from "vitest";
import { dinero, leerMonto } from "@/lib/dinero";

describe("leerMonto", () => {
  it.each([
    ["600", 60000], ["2.99", 299], ["2,99", 299], ["12,5", 1250], ["$ 45", 4500], ["US$45", 4500],
    ["1,500.50", 150050], ["1.500,50", 150050], ["1.500", 150000], ["1,500", 150000],
    ["1,234,567", 123456700], ["0", 0], ["0.05", 5], ["7.", 700], ["9999999.99", 999999999],
  ])("%s → %i centavos", (texto, esperado) => expect(leerMonto(texto)).toBe(esperado));

  it.each(["", "  ", "abc", "-5", "1e5", "12abc", "0.125", "1.2.3", "1,50,000", "1.500.50", ".", "10000000", "9".repeat(40)])(
    "rechaza %j", (texto) => expect(leerMonto(texto)).toBeNull());
});

describe("dinero", () => {
  it.each([[30800, "$308"], [299, "$2.99"], [125050, "$1,250.50"], [5, "$0.05"], [-15000, "−$150"], [0, "$0"], [123456789, "$1,234,567.89"]])(
    "%i → %s", (c, texto) => expect(dinero(c)).toBe(texto));
});
