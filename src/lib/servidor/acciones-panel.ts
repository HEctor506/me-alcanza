"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hoyEnEcuador } from "@/lib/calculo/fechas";
import { leerMonto } from "@/lib/dinero";
import { registrarError } from "./peticion";
import { exigirCuentaLista } from "./sesion";
import { clienteSupabase } from "./supabase";

const monto = (minimo: number) => z.string().transform((t, ctx) => {
  const c = t.trim() === "" && minimo === 0 ? 0 : leerMonto(t);
  if (c === null || c < minimo) { ctx.addIssue({ code: "custom", message: "Escribe un monto válido, por ejemplo 12.50." }); return z.NEVER; }
  return c;
});
const nombre = z.string().trim().min(1, "Escribe un nombre.").max(60, "Máximo 60 letras.");
const fecha = z.iso.date("Elige una fecha válida.");
const id = z.uuid();

const esquema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("movimiento"), id: id.optional(), tipo: z.enum(["gasto", "ingreso"]), monto: monto(1), categoria: z.string().min(1).max(40), nota: z.string().trim().max(80), fecha }),
  z.object({ op: z.literal("fijo"), nombre, monto: monto(1), dia: z.coerce.number("El día va de 1 a 31.").int().min(1, "El día va de 1 a 31.").max(31, "El día va de 1 a 31.") }),
  z.object({ op: z.literal("pagar"), id }),
  z.object({ op: z.literal("ajustes"), sueldo: monto(0), meta_ahorro: monto(0) }),
  z.object({ op: z.literal("meta"), nombre, objetivo: monto(1) }),
  z.object({ op: z.literal("aportar"), id, monto: monto(1), sentido: z.enum(["guardar", "retirar"]) }),
  z.object({ op: z.literal("borrar"), tipo: z.enum(["movimiento", "fijo", "meta"]), id }),
]);

export async function operar(fd: FormData): Promise<{ error?: string }> {
  await exigirCuentaLista("/panel");
  const r = esquema.safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: r.error.issues[0]?.message ?? "Revisa los datos." };
  const d = r.data;
  const hoy = hoyEnEcuador();
  const [funcion, args]: [string, Record<string, unknown>] =
    d.op === "movimiento" ? ["guardar_movimiento", { p_id: d.id ?? null, p_tipo: d.tipo, p_monto: d.monto, p_categoria: d.categoria, p_nota: d.nota, p_fecha: d.fecha }]
    : d.op === "fijo" ? ["guardar_fijo", { p_nombre: d.nombre, p_monto: d.monto, p_dia: d.dia, p_desde: hoy }]
    : d.op === "pagar" ? ["pagar_fijo", { p_id: d.id, p_fecha: hoy }]
    : d.op === "ajustes" ? ["guardar_ajustes", { p_sueldo: d.sueldo, p_meta_ahorro: d.meta_ahorro }]
    : d.op === "meta" ? ["crear_meta", { p_nombre: d.nombre, p_objetivo: d.objetivo }]
    : d.op === "aportar" ? ["aportar", { p_meta: d.id, p_monto: d.sentido === "retirar" ? -d.monto : d.monto, p_fecha: hoy }]
    : ["borrar_dato", { p_tipo: d.tipo, p_id: d.id }];

  try {
    const { data, error } = await (await clienteSupabase()).rpc(funcion, args);
    if (error) {
      if (error.message?.includes("retirar más")) return { error: "No puedes retirar más de lo guardado." };
      registrarError("panel", new Error(`${funcion}: ${error.code ?? "sin código"}`));
      return { error: "No pudimos guardar. Intenta de nuevo." };
    }
    if (data === "limite") return { error: "El plan Gratis incluye 1 meta." };
  } catch (e) {
    registrarError("panel", e);
    return { error: "No pudimos conectar. Revisa tu internet." };
  }
  revalidatePath("/panel");
  return {};
}
