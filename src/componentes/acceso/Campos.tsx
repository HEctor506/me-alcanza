"use client";
import { useId, useState } from "react";
import { useFormStatus } from "react-dom";

type PropsCampo = Omit<React.InputHTMLAttributes<HTMLInputElement>, "id"> & {
  etiqueta: string;
  /** Texto de ayuda debajo de la etiqueta. */
  ayuda?: string;
  invalido?: boolean;
  /** id del mensaje de error del formulario, para que el lector de pantalla lo lea con el campo. */
  idError?: string;
};

export function Campo({ etiqueta, ayuda, invalido, idError, ...props }: PropsCampo) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">{etiqueta}</label>
      {ayuda && <p id={`${id}-ayuda`} className="-mt-1 mb-1.5 text-sm text-suave">{ayuda}</p>}
      <input
        id={id} className="campo" aria-invalid={invalido || undefined}
        aria-describedby={[ayuda && `${id}-ayuda`, invalido && idError].filter(Boolean).join(" ") || undefined}
        {...props}
      />
    </div>
  );
}

export function CampoContrasena(props: Omit<PropsCampo, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Campo {...props} className="campo pr-20" type={visible ? "text" : "password"} minLength={props.minLength} maxLength={72} autoCapitalize="none" spellCheck={false} />
      <button
        type="button" onClick={() => setVisible((v) => !v)} aria-pressed={visible}
        className="absolute bottom-0 right-0 flex min-h-13 min-w-16 items-center justify-center rounded-r-[0.875rem] px-3 text-sm font-semibold text-suave hover:text-tinta"
      >
        {visible ? "Ocultar" : "Mostrar"}
        <span className="sr-only"> la contraseña</span>
      </button>
    </div>
  );
}

export function Casilla({ children, invalido, idError, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { invalido?: boolean; idError?: string }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" className="mt-0.5 size-6 shrink-0 accent-sol" aria-invalid={invalido || undefined} aria-describedby={invalido ? idError : undefined} {...props} />
      <span>{children}</span>
    </label>
  );
}

export function BotonEnviar({ children, enviando, className = "boton w-full" }: { children: React.ReactNode; enviando: string; className?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending}>{pending ? enviando : children}</button>;
}

/** Error del formulario. Siempre presente para que los lectores de pantalla anuncien los cambios. */
export function MensajeError({ id, texto }: { id: string; texto?: string }) {
  return <p id={id} role="alert" className="min-h-6 font-semibold text-coral">{texto}</p>;
}

export function Aviso({ titulo, children }: { titulo: string; children?: React.ReactNode }) {
  return (
    <div role="status" className="rounded-2xl bg-noche p-5">
      <p className="cifra text-xl text-sol">{titulo}</p>
      {children && <div className="mt-2 space-y-2">{children}</div>}
    </div>
  );
}
