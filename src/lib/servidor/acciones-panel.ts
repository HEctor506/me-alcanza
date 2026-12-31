"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { horaEnEcuador, hoyEnEcuador } from "@/lib/calculo/fechas";
import { leerMonto } from "@/lib/dinero";
import { MONEDAS } from "@/lib/panel";
import { registrarError } from "./peticion";
import { exigirCuentaLista } from "./sesion";
import { clienteSupabase } from "./supabase";

const monto = (minimo: number) => z.string().transform((t, ctx) => {
  const c = t.trim() === "" && minimo === 0 ? 0 : leerMonto(t);
  if (c === null || c < minimo) { ctx.addIssue({ code: "custom", message: "Escribe un monto válido, por ejemplo 12.50." }); return z.NEVER; }
  return c;
});
const opcional = <T extends z.ZodType>(e: T) => z.preprocess((v) => (v === "" ? undefined : v), e.optional());
const entero = (min: number, max: number, mensaje: string) => z.coerce.number(mensaje).int(mensaje).min(min, mensaje).max(max, mensaje);
const nombre = z.string().trim().min(1, "Escribe un nombre.").max(60, "Máximo 60 letras.");
const nota = (max: number) => z.string().trim().max(max, `La nota puede tener hasta ${max} letras.`).default("");
const fecha = z.iso.date("Elige una fecha válida.").refine((f) => f >= "2000-01-01" && f <= "2100-12-31", "Elige una fecha válida.");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Elige una hora válida.");
const categoria = z.string().trim().min(1).max(40);
// Como en la referencia: un día vacío o fuera de rango se lleva a 1…31.
const dia = z.string().default("").transform((t) => Math.min(31, Math.max(1, parseInt(t, 10) || 1)));
const id = z.uuid();
const tipoDato = z.enum(["movimiento", "fijo", "deuda", "cobro", "meta", "aporte"]);

const esquema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("movimiento"), tipo: z.enum(["gasto", "ingreso"]), monto: monto(1), categoria, nota: nota(80), fecha: opcional(fecha), hora: opcional(hora) }),
  z.object({
    op: z.literal("ajustes"), sueldo: opcional(monto(0)), meta_ahorro: opcional(monto(0)), ahorro_ideal: opcional(monto(0)),
    moneda: opcional(z.enum(MONEDAS.map((m) => m[0]) as [string, ...string[]])), listo: opcional(z.literal("si")),
  }),
  z.object({ op: z.literal("fijo"), nombre, monto: monto(1), dia, categoria }),
  z.object({
    op: z.literal("deuda"), nombre, tipo: z.enum(["cuotas", "fija"]), cuota: monto(1), dia,
    cuotas: opcional(entero(1, 600, "El total de cuotas va de 1 a 600.")), pagadas_antes: opcional(z.coerce.number().int().catch(0)),
  }).refine((d) => d.tipo === "fija" || d.cuotas, { message: "Escribe el total de cuotas.", path: ["cuotas"] }),
  z.object({ op: z.literal("cobro"), persona: nombre, monto: monto(1), nota: nota(80), fecha: opcional(fecha) }),
  z.object({ op: z.literal("pagar"), tipo: z.enum(["fijo", "deuda"]), id, fecha: opcional(fecha) }),
  z.object({ op: z.literal("cobrado"), id, cobrado: z.enum(["si", "no"]) }),
  z.object({ op: z.literal("meta"), id: opcional(id), nombre, objetivo: monto(1), nota: nota(80) }),
  z.object({ op: z.literal("ahorro"), meta: opcional(id), sentido: z.enum(["dep", "ret"]), monto: monto(1), nota: nota(100) }),
  z.object({ op: z.literal("borrar"), tipo: tipoDato, id }),
  z.object({
    op: z.literal("restaurar"), tipo: tipoDato.exclude(["meta"]),
    dato: z.string().max(10_000).transform((t, ctx) => {
      try {
        const v: unknown = JSON.parse(t);
        if (v && typeof v === "object" && !Array.isArray(v)) return v;
      } catch { /* abajo */ }
      ctx.addIssue({ code: "custom", message: "No se pudo deshacer." });
      return z.NEVER;
    }),
  }),
]);
type Op = z.infer<typeof esquema>;

/** Qué función de la base llama cada operación del panel. */
function llamada(d: Op, hoy: string, ahora: string): [string, Record<string, unknown>] {
  switch (d.op) {
    case "movimiento": {
      // Hoy se guarda con la hora exacta; en otro día, con la hora que se eligió.
      const otroDia = d.fecha && d.fecha !== hoy;
      return ["anotar_movimiento", { p_tipo: d.tipo, p_monto: d.monto, p_categoria: d.categoria, p_nota: d.nota, p_fecha: d.fecha ?? hoy, p_hora: otroDia ? (d.hora ?? "12:00") : ahora }];
    }
    case "ajustes": return ["actualizar_ajustes", {
      p_sueldo: d.sueldo ?? null, p_meta_ahorro: d.meta_ahorro ?? null, p_ahorro_ideal: d.ahorro_ideal ?? null, p_moneda: d.moneda ?? null, p_listo: d.listo ? true : null,
    }];
    case "fijo": return ["crear_fijo", { p_nombre: d.nombre, p_monto: d.monto, p_dia: d.dia, p_categoria: d.categoria, p_desde: hoy }];
    case "deuda": return ["crear_deuda", {
      p_nombre: d.nombre, p_tipo: d.tipo, p_cuota: d.cuota, p_cuotas: d.cuotas ?? null, p_pagadas_antes: d.pagadas_antes ?? 0, p_dia: d.dia, p_desde: hoy,
    }];
    case "cobro": return ["crear_cobro", { p_persona: d.persona, p_monto: d.monto, p_nota: d.nota, p_fecha: d.fecha ?? hoy }];
    case "pagar": {
      const otroMes = d.fecha && d.fecha.slice(0, 7) !== hoy.slice(0, 7);
      return ["pagar_compromiso", { p_tipo: d.tipo, p_id: d.id, p_fecha: otroMes ? d.fecha : hoy, p_hora: otroMes ? "12:00" : ahora }];
    }
    case "cobrado": return ["marcar_cobrado", { p_id: d.id, p_cobrado: d.cobrado === "si", p_fecha: hoy }];
    case "meta": return ["guardar_meta", { p_id: d.id ?? null, p_nombre: d.nombre, p_objetivo: d.objetivo, p_nota: d.nota }];
    case "ahorro": return ["guardar_ahorro", { p_meta: d.meta ?? null, p_monto: d.sentido === "ret" ? -d.monto : d.monto, p_nota: d.nota, p_fecha: hoy }];
    case "borrar": return ["eliminar_dato", { p_tipo: d.tipo, p_id: d.id }];
    case "restaurar": return ["restaurar_dato", { p_tipo: d.tipo, p_dato: d.dato }];
  }
}

const RESPUESTAS: Record<string, string> = { limite: "El plan Gratis incluye 1 meta. Con Pro creas todas las que quieras." };

export type Resultado = { error?: string; id?: string; dato?: Record<string, unknown> };

export async function operar(fd: FormData): Promise<Resultado> {
  await exigirCuentaLista("/panel");
  const r = esquema.safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: r.error.issues[0]?.message ?? "Revisa los datos." };
  const [funcion, args] = llamada(r.data, hoyEnEcuador(), horaEnEcuador());

  let resultado: Resultado = {};
  try {
    const supabase = await clienteSupabase();
    const permitido = await supabase.rpc("consumir_mi_limite");
    if (permitido.data === false) return { error: "Hiciste muchos cambios seguidos. Espera un minuto." };
    const { data, error } = await supabase.rpc(funcion, args);
    if (error) {
      if (error.message?.includes("retirar más")) return { error: "No puedes retirar más de lo guardado." };
      if (error.message?.includes("ya está pagada")) return { error: "Esa deuda ya está pagada por completo." };
      if (error.message?.includes("solo_pro")) return { error: "Esto es del plan Pro. Tus datos se conservan y siguen a la vista." };
      registrarError("panel", new Error(`${funcion}: ${error.code ?? "sin código"}`));
      return { error: "No pudimos guardar. Intenta de nuevo." };
    }
    if (typeof data === "string" && RESPUESTAS[data]) return { error: RESPUESTAS[data] };
    if (typeof data === "string" && funcion !== "guardar_meta") resultado = { id: data };
    if (data && typeof data === "object") resultado = { dato: data as Record<string, unknown> };
  } catch (e) {
    registrarError("panel", e);
    return { error: "No pudimos conectar. Revisa tu internet." };
  }
  revalidatePath("/panel");
  return resultado;
}
