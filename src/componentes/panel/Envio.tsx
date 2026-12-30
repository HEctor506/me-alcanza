"use client";
import { useState, useTransition } from "react";
import { operar } from "@/lib/servidor/acciones-panel";

/** Formulario que solo se vacía si se guardó; si hay error conserva lo escrito. */
export function Formulario({ op, children, className, alGuardar, confirmar }: {
  op: string; children: React.ReactNode; className?: string; alGuardar?: () => void; confirmar?: string;
}) {
  const [error, setError] = useState("");
  const [ocupado, iniciar] = useTransition();
  return (
    <form className={className} onSubmit={(e) => {
      e.preventDefault();
      if (ocupado || (confirmar && !window.confirm(confirmar))) return;
      const form = e.currentTarget;
      const datos = new FormData(form, (e.nativeEvent as SubmitEvent).submitter);
      datos.set("op", op);
      iniciar(async () => {
        try {
          const r = await operar(datos);
          setError(r.error ?? "");
          if (!r.error) { form.reset(); alGuardar?.(); }
        } catch {
          setError("No hay conexión. Intenta de nuevo.");
        }
      });
    }}>
      <fieldset disabled={ocupado} className="contents">{children}</fieldset>
      {error && <p role="alert" className="basis-full font-semibold text-coral">{error}</p>}
    </form>
  );
}
