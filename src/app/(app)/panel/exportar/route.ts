import { hoyEnEcuador } from "@/lib/calculo/fechas";
import { acumuladoMeta, cuotasRestantes, type Datos } from "@/lib/panel";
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
    { nombre: "Movimientos", anchos: [12, 8, 10, 16, 14, 30],
      filas: [["Fecha", "Hora", "Tipo", "Categoría", "Monto", "Nota"], ...d.movimientos.map((m) => [m.fecha, m.hora, m.tipo === "gasto" ? "Pago" : "Ingreso", m.categoria, { centavos: m.tipo === "gasto" ? -m.monto : m.monto }, m.nota])] },
    { nombre: "Gastos fijos", anchos: [24, 14, 12, 16, 12],
      filas: [["Nombre", "Monto mensual", "Día de pago", "Categoría", "Desde"], ...d.fijos.map((f) => [f.nombre, { centavos: f.monto }, f.dia, f.categoria, f.desde])] },
    { nombre: "Deudas", anchos: [24, 18, 14, 10, 12, 12, 12],
      filas: [["Nombre", "Tipo", "Pago mensual", "Cuotas", "Quedan", "Día de pago", "Desde"], ...d.deudas.map((x) => [x.nombre, x.tipo === "fija" ? "Fija mensual" : "En cuotas", { centavos: x.cuota }, x.tipo === "fija" ? "" : x.cuotas, x.tipo === "fija" ? "" : cuotasRestantes(d, x), x.dia, x.desde])] },
    { nombre: "Te deben", anchos: [24, 14, 12, 12, 30],
      filas: [["Persona", "Monto", "Desde", "Cobrado", "Nota"], ...d.cobros.map((c) => [c.persona, { centavos: c.monto }, c.fecha, c.cobrado_en ?? "", c.nota])] },
    { nombre: "Metas", anchos: [24, 14, 14, 30],
      filas: [["Meta", "Objetivo", "Llevas", "Nota"], ...d.metas.map((m) => [m.nombre, { centavos: m.objetivo }, { centavos: acumuladoMeta(d, m.id) }, m.nota])] },
    { nombre: "Ahorro", anchos: [12, 8, 24, 14, 30],
      filas: [["Fecha", "Hora", "Para", "Monto", "Descripción"], ...d.aportes.map((a) => [a.fecha, a.hora, metas.get(a.meta_id ?? "") ?? "Todas las metas", { centavos: a.monto }, a.nota])] },
  ];
  return new Response(new Uint8Array(crearXlsx(hojas)), {
    headers: {
      ...sinCache,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="me-alcanza-${hoyEnEcuador()}.xlsx"`,
    },
  });
}
