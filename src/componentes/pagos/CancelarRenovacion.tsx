"use client";
import { useActionState, useId } from "react";
import { BotonEnviar, Casilla, MensajeError } from "@/componentes/acceso/Campos";
import { cancelarRenovacion } from "@/lib/servidor/acciones-pagos";

export function CancelarRenovacion({ hasta }: { hasta: string | null }) {
  const id = useId();
  const [estado, accion] = useActionState(cancelarRenovacion, undefined);
  if (estado?.aviso) return <p role="status" className="font-semibold text-turquesa">{estado.aviso}</p>;
  return (
    <details className="rounded-2xl bg-noche p-4">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Cancelar la renovación</summary>
      <form action={accion} className="mt-3 space-y-3" noValidate>
        <p className="text-suave">No se te volverá a cobrar.{hasta ? ` Sigues con Pro hasta el ${hasta}; después pasas a Gratis y no pierdes nada de lo que anotaste.` : ""}</p>
        <Casilla name="confirmo" value="si" required invalido={Boolean(estado?.error)} idError={`${id}-e`}>Sí, quiero cancelar la renovación.</Casilla>
        <MensajeError id={`${id}-e`} texto={estado?.error} />
        <BotonEnviar enviando="Cancelando…" className="boton bg-coral! hover:bg-[#ffb3a5]!">Cancelar la renovación</BotonEnviar>
      </form>
    </details>
  );
}
