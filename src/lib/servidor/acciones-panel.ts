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
const entero = (min: number, max: number, mensaje: string) => z.coerce.number(mensaje).int(mensaje).min(min, mensaje).max(max, mensaje);
const nombre = z.string().trim().min(1, "Escribe un nombre.").max(60, "Máximo 60 letras.");
const nota = z.string().trim().max(80, "La nota puede tener hasta 80 letras.").default("");
const fecha = z.iso.date("Elige una fecha válida.");
const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Elige el mes de la primera cuota pendiente.");
const dia = entero(1, 31, "El día va de 1 a 31.");
const id = z.uuid();

const esquema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("movimiento"), id: id.optional(), tipo: z.enum(["gasto", "ingreso"]), monto: monto(1), categoria: z.string().min(1).max(40), nota, fecha }),
  z.object({ op: z.literal("fijo"), id: id.optional(), nombre, monto: monto(1), dia }),
  z.object({ op: z.literal("pagar"), id }),
  z.object({ op: z.literal("ajustes"), sueldo: monto(0), meta_ahorro: monto(0) }),
  z.object({ op: z.literal("meta"), id: id.optional(), nombre, objetivo: monto(1) }),
  z.object({ op: z.literal("aportar"), id, monto: monto(1), sentido: z.enum(["guardar", "retirar"]) }),
  z.object({
    op: z.literal("deuda"), id: id.optional(), nombre, cuota: monto(1),
    cuotas: entero(1, 600, "El total de cuotas va de 1 a 600."), pagadas_antes: entero(0, 600, "Las cuotas pagadas van de 0 a 600."), dia, desde: mes,
  }).refine((d) => d.pagadas_antes < d.cuotas, { message: "Las cuotas ya pagadas tienen que ser menos que el total." }),
  z.object({ op: z.literal("pagar_deuda"), id }),
  z.object({ op: z.literal("cobro"), id: id.optional(), persona: nombre, monto: monto(1), nota, fecha }),
  z.object({ op: z.literal("cobrado"), id, cobrado: z.enum(["si", "no"]) }),
  z.object({ op: z.literal("borrar"), tipo: z.enum(["movimiento", "fijo", "meta", "deuda", "cobro", "aporte"]), id }),
]);
type Op = z.infer<typeof esquema>;

/** Qué función de la base llama cada operación del panel. */
function llamada(d: Op, hoy: string): [string, Record<string, unknown>] {
  switch (d.op) {
    case "movimiento": return ["guardar_movimiento", { p_id: d.id ?? null, p_tipo: d.tipo, p_monto: d.monto, p_categoria: d.categoria, p_nota: d.nota, p_fecha: d.fecha }];
    case "fijo": return d.id
      ? ["editar_fijo", { p_id: d.id, p_nombre: d.nombre, p_monto: d.monto, p_dia: d.dia }]
      : ["guardar_fijo", { p_nombre: d.nombre, p_monto: d.monto, p_dia: d.dia, p_desde: hoy }];
    case "pagar": return ["pagar_fijo", { p_id: d.id, p_fecha: hoy }];
    case "ajustes": return ["guardar_ajustes", { p_sueldo: d.sueldo, p_meta_ahorro: d.meta_ahorro }];
    case "meta": return d.id
      ? ["editar_meta", { p_id: d.id, p_nombre: d.nombre, p_objetivo: d.objetivo }]
      : ["crear_meta", { p_nombre: d.nombre, p_objetivo: d.objetivo }];
    case "aportar": return ["aportar", { p_meta: d.id, p_monto: d.sentido === "retirar" ? -d.monto : d.monto, p_fecha: hoy }];
    case "deuda": return ["guardar_deuda", {
      p_id: d.id ?? null, p_nombre: d.nombre, p_cuota: d.cuota, p_cuotas: d.cuotas, p_pagadas_antes: d.pagadas_antes, p_dia: d.dia, p_desde: `${d.desde}-01`,
    }];
    case "pagar_deuda": return ["pagar_deuda", { p_id: d.id, p_fecha: hoy }];
    case "cobro": return ["guardar_cobro", { p_id: d.id ?? null, p_persona: d.persona, p_monto: d.monto, p_nota: d.nota, p_fecha: d.fecha }];
    case "cobrado": return ["marcar_cobrado", { p_id: d.id, p_cobrado: d.cobrado === "si", p_fecha: hoy }];
    case "borrar": return ["borrar_dato", { p_tipo: d.tipo, p_id: d.id }];
  }
}

const RESPUESTAS: Record<string, string> = {
  limite: "El plan Gratis incluye 1 meta.",
  pagada: "Esa deuda ya está pagada por completo.",
};

export async function operar(fd: FormData): Promise<{ error?: string }> {
  await exigirCuentaLista("/panel");
  const r = esquema.safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: r.error.issues[0]?.message ?? "Revisa los datos." };
  const [funcion, args] = llamada(r.data, hoyEnEcuador());

  try {
    const supabase = await clienteSupabase();
    const permitido = await supabase.rpc("consumir_mi_limite");
    if (permitido.data === false) return { error: "Hiciste muchos cambios seguidos. Espera un minuto." };
    const { data, error } = await supabase.rpc(funcion, args);
    if (error) {
      if (error.message?.includes("retirar más")) return { error: "No puedes retirar más de lo guardado." };
      if (error.message?.includes("solo_pro")) return { error: "Esto es del plan Pro. Tus datos se conservan y siguen a la vista." };
      registrarError("panel", new Error(`${funcion}: ${error.code ?? "sin código"}`));
      return { error: "No pudimos guardar. Intenta de nuevo." };
    }
    if (typeof data === "string" && RESPUESTAS[data]) return { error: RESPUESTAS[data] };
  } catch (e) {
    registrarError("panel", e);
    return { error: "No pudimos conectar. Revisa tu internet." };
  }
  revalidatePath("/panel");
  return {};
}
