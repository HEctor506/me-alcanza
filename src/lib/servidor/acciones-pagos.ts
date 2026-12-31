"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cancelarRenovacionEnFreemius, configFreemius, sincronizarLicencia } from "./freemius";
import { registrarError } from "./peticion";
import { exigirUsuario } from "./sesion";
import { clienteSupabase } from "./supabase";

export type EstadoPago = { error?: string; aviso?: string } | undefined;

const esquemaMia = z.object({ licencia_id: z.string().regex(/^\d{1,18}$/), vigente: z.boolean(), renovacion_cancelada: z.boolean() }).nullable();

/** Cancela la renovación de Pro. La persona sigue con Pro hasta que vence lo que ya pagó. */
export async function cancelarRenovacion(_: EstadoPago, fd: FormData): Promise<EstadoPago> {
  await exigirUsuario("/cuenta");
  if (fd.get("confirmo") !== "si") return { error: "Marca la casilla para confirmar." };
  const c = configFreemius();
  if (!c) return { error: "Los pagos todavía no están configurados en este sitio." };
  try {
    const supabase = await clienteSupabase();
    const limite = await supabase.rpc("consumir_limite_cuenta", { p_accion: "pago" });
    if (limite.error) throw new Error(`consumir_limite_cuenta: ${limite.error.code ?? "sin código"}`);
    if (limite.data === false) return { error: "Hubo muchos intentos. Espera una hora y prueba de nuevo." };
    // La licencia sale de la base y es la de quien tiene la sesión: nadie puede cancelar la de otra persona.
    const { data, error } = await supabase.rpc("mi_suscripcion");
    if (error) throw new Error(`mi_suscripcion: ${error.code ?? "sin código"}`);
    const mia = esquemaMia.parse(data);
    if (!mia?.vigente) return { error: "No tienes una suscripción activa." };
    if (!mia.renovacion_cancelada) await cancelarRenovacionEnFreemius(c, mia.licencia_id);
    await sincronizarLicencia(c, mia.licencia_id);
  } catch (e) {
    registrarError("cancelar-renovacion", e);
    return { error: "No pudimos cancelar. Intenta de nuevo en un momento o escríbenos." };
  }
  revalidatePath("/", "layout");
  return { aviso: "Listo: cancelaste la renovación. No se te cobrará más." };
}
