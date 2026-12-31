import { hoyEnEcuador } from "@/lib/calculo/fechas";
import { cuotasRestantes, guardadoEn, type Datos } from "@/lib/panel";
import { registrarError } from "@/lib/servidor/peticion";
import { exigirCuentaLista } from "@/lib/servidor/sesion";
import { clienteSupabase } from "@/lib/servidor/supabase";
import { crearXlsx, type Hoja } from "@/lib/servidor/xlsx";

const sinCache = { "Cache-Control": "private, no-store" };

/** Descarga todos los datos de la persona en un .xlsx. Es del plan Pro. */
export async function GET() {
  const { cuenta } = await exigirCuentaLista("/panel");
  if (cuenta.plan !== "pro") return new Response("Exportar a Excel es del plan Pro.", { status: 403, headers: sinCache });

  const { data, error } = await (await clienteSupabase()).rpc("mis_datos");
  if (error || !data) {
    registrarError("exportar", new Error(`mis_datos: ${error?.code ?? "vacío"}`));
    return new Response("No pudimos preparar el archivo. Intenta de nuevo.", { status: 503, headers: sinCache });
  }
  const d = data as Datos;
  const metas = new Map(d.metas.map((m) => [m.id, m.nombre]));
  const hojas: Hoja[] = [
    { nombre: "Movimientos", anchos: [12, 10, 16, 14, 30],
      filas: [["Fecha", "Tipo", "Categoría", "Monto", "Nota"], ...d.movimientos.map((m) => [m.fecha, m.tipo === "gasto" ? "Gasto" : "Ingreso", m.categoria, { centavos: m.tipo === "gasto" ? -m.monto : m.monto }, m.nota])] },
    { nombre: "Gastos fijos", anchos: [24, 14, 12, 12],
      filas: [["Nombre", "Monto mensual", "Día de pago", "Desde"], ...d.fijos.map((f) => [f.nombre, { centavos: f.monto }, f.dia, f.desde])] },
    { nombre: "Deudas", anchos: [24, 14, 10, 12, 12, 12],
      filas: [["Nombre", "Cuota", "Cuotas", "Quedan", "Día de pago", "Desde"], ...(d.deudas ?? []).map((x) => [x.nombre, { centavos: x.cuota }, x.cuotas, cuotasRestantes(d, x), x.dia, x.desde])] },
    { nombre: "Te deben", anchos: [24, 14, 12, 12, 30],
      filas: [["Persona", "Monto", "Desde", "Cobrado", "Nota"], ...(d.cobros ?? []).map((c) => [c.persona, { centavos: c.monto }, c.fecha, c.cobrado_en ?? "", c.nota])] },
    { nombre: "Metas", anchos: [24, 14, 14],
      filas: [["Meta", "Objetivo", "Guardado"], ...d.metas.map((m) => [m.nombre, { centavos: m.objetivo }, { centavos: guardadoEn(d, m.id) }])] },
    { nombre: "Ahorro", anchos: [12, 24, 14],
      filas: [["Fecha", "Meta", "Monto"], ...d.aportes.map((a) => [a.fecha, metas.get(a.meta_id ?? "") ?? "Ahorro", { centavos: a.monto }])] },
  ];
  return new Response(new Uint8Array(crearXlsx(hojas)), {
    headers: {
      ...sinCache,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="me-alcanza-${hoyEnEcuador()}.xlsx"`,
    },
  });
}
