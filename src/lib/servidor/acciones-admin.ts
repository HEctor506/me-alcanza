"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { registrarError } from "./peticion";
import { exigirCuentaLista } from "./sesion";
import { clienteSupabase } from "./supabase";

const esquema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("extender"), usuario: z.uuid(), dias: z.coerce.number().int().min(1).max(365) }),
  z.object({ op: z.literal("terminar"), usuario: z.uuid() }),
]);

/** Cambios del administrador. La base vuelve a comprobar el rol y deja todo en la auditoría. */
export async function operarAdmin(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const { cuenta } = await exigirCuentaLista("/admin");
  if (cuenta.rol !== "admin") return { error: "Solo administradores." };
  const r = esquema.safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: "Revisa los datos: los días van de 1 a 365." };
  const d = r.data;
  try {
    const { error } = d.op === "extender"
      ? await (await clienteSupabase()).rpc("admin_extender_prueba", { p_usuario: d.usuario, p_dias: d.dias })
      : await (await clienteSupabase()).rpc("admin_terminar_prueba", { p_usuario: d.usuario });
    if (error) {
      registrarError("admin", new Error(`${d.op}: ${error.code ?? "sin código"}`));
      return { error: "No se pudo guardar." };
    }
  } catch (e) {
    registrarError("admin", e);
    return { error: "No pudimos conectar." };
  }
  revalidatePath("/admin");
  return { ok: d.op === "extender" ? `Prueba extendida ${d.dias} días.` : "Prueba terminada." };
}
