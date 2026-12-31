"use client";
import { useActionState } from "react";
import { operarAdmin } from "@/lib/servidor/acciones-admin";

const menor = "inline-flex min-h-11 items-center rounded-xl bg-noche-3 px-3 text-sm font-semibold hover:bg-linea disabled:opacity-60";

export function AccionesUsuario({ id, correo }: { id: string; correo: string }) {
  const [estado, accion, ocupado] = useActionState(operarAdmin, {});
  return (
    <form action={accion} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="usuario" value={id} />
      <label className="flex flex-col gap-1 text-xs text-suave">Días
        <input name="dias" type="number" min={1} max={365} defaultValue={14} className="campo w-20! min-h-11!" aria-label={`Días de prueba para ${correo}`} />
      </label>
      <button name="op" value="extender" className={menor} disabled={ocupado}>Dar días de Pro</button>
      <button name="op" value="terminar" className={menor} disabled={ocupado}
        onClick={(e) => { if (!window.confirm(`¿Terminar la prueba de ${correo}? Pasa a Gratis ahora.`)) e.preventDefault(); }}>Terminar prueba</button>
      <p role="status" className="basis-full text-sm">
        {estado.ok && <span className="text-turquesa">{estado.ok}</span>}
        {estado.error && <span className="text-coral">{estado.error}</span>}
      </p>
    </form>
  );
}
