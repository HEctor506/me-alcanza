"use client";
import { useState } from "react";
import { Formulario } from "./Envio";

export const caja = "rounded-3xl bg-noche-2 p-5 sm:p-6";
export const menor = "inline-flex min-h-11 items-center rounded-xl bg-noche-3 px-3 text-sm font-semibold hover:bg-linea";
export const enlace = "inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4";
export const paraCampo = (c: number) => (c ? (c / 100).toFixed(2) : "");
export const fechaCorta = (f: string) => `${f.slice(8)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;

export function Campo({ etiqueta, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { etiqueta: string }) {
  return <label className="flex min-w-0 flex-1 basis-36 flex-col gap-1 text-sm text-suave">{etiqueta}<input className="campo" autoComplete="off" {...p} /></label>;
}
export const Monto = (p: React.ComponentProps<typeof Campo>) => <Campo inputMode="decimal" maxLength={14} placeholder="0" {...p} />;

/** Botón de borrar con confirmación. */
export function Borrar({ tipo, id, pregunta, texto = "Borrar", className = menor }: { tipo: string; id: string; pregunta: string; texto?: string; className?: string }) {
  return (
    <Formulario op="borrar" confirmar={pregunta}>
      <input type="hidden" name="tipo" value={tipo} /><input type="hidden" name="id" value={id} />
      <button className={className}>{texto}</button>
    </Formulario>
  );
}

/** Muestra un elemento de una lista; al tocar «Editar» lo cambia por su formulario. */
export function Editable({ vista, formulario, puedeEditar = true, nombre }: {
  vista: React.ReactNode; formulario: (cerrar: () => void) => React.ReactNode; puedeEditar?: boolean; nombre: string;
}) {
  const [editando, setEditando] = useState(false);
  if (editando) return <>{formulario(() => setEditando(false))}</>;
  return (
    <>
      {vista}
      {puedeEditar && <button type="button" className={menor} onClick={() => setEditando(true)}>Editar<span className="sr-only"> {nombre}</span></button>}
    </>
  );
}

/** Aviso para lo que queda en solo lectura en el plan Gratis. */
export function SoloLectura({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 rounded-xl border border-sol/60 p-3 text-sm">{children}</p>;
}
