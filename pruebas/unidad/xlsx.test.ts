import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { crearXlsx } from "@/lib/servidor/xlsx";

/** Lee un zip sin librerías: lista de archivos y su contenido. */
function leerZip(b: Buffer): Map<string, string> {
  const r = new Map<string, string>();
  let i = 0;
  while (b.readUInt32LE(i) === 0x04034b50) {
    const tam = b.readUInt32LE(i + 18), largoNombre = b.readUInt16LE(i + 26), extra = b.readUInt16LE(i + 28);
    const nombre = b.toString("utf8", i + 30, i + 30 + largoNombre);
    const inicio = i + 30 + largoNombre + extra;
    r.set(nombre, inflateRawSync(b.subarray(inicio, inicio + tam)).toString("utf8"));
    i = inicio + tam;
  }
  return r;
}

describe("exportar a Excel", () => {
  const archivo = crearXlsx([{ nombre: "Movimientos", filas: [["Fecha", "Monto", "Nota"], ["2026-12-10", { centavos: -1250 }, "=HYPERLINK(\"x\") <b> & \u0001"]] }, { nombre: "Metas/Ahorro", filas: [["Meta"]] }]);
  const zip = leerZip(archivo);
  it("es un zip con las partes que Excel necesita", () => {
    expect(archivo.subarray(0, 2).toString()).toBe("PK");
    for (const p of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]) expect(zip.has(p), p).toBe(true);
  });
  it("escribe montos en dólares con formato y el texto escapado, nunca como fórmula", () => {
    const hoja = zip.get("xl/worksheets/sheet1.xml")!;
    expect(hoja).toContain('<c r="B2" s="2"><v>-12.5</v></c>');
    expect(hoja).toContain("=HYPERLINK(&quot;x&quot;) &lt;b&gt; &amp; ");
    expect(hoja).not.toContain("<f>");
    expect(hoja).not.toContain("\u0001");
  });
  it("limpia los nombres de hoja que Excel no acepta", () => {
    expect(zip.get("xl/workbook.xml")).toContain('name="Metas Ahorro"');
  });
});
