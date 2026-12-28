"use client";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { leerOrigen } from "@/lib/navegador";

const ERRORES: Record<number, string> = {
  400: "Revisa el correo: parece incompleto.",
  429: "Hubo muchos intentos desde tu red. Espera unos minutos y prueba de nuevo.",
};

export function ListaEspera() {
  const id = useId();
  const correoRef = useRef<HTMLInputElement>(null);
  const [estado, setEstado] = useState<"listo" | "enviando" | "guardado">("listo");
  const [error, setError] = useState<{ campo?: "correo" | "acepta"; texto: string } | null>(null);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (estado === "enviando") return;
    const datos = new FormData(e.currentTarget);
    const correo = String(datos.get("correo")).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) {
      setError({ campo: "correo", texto: "Escribe un correo completo, como nombre@correo.com." });
      correoRef.current?.focus();
      return;
    }
    if (!datos.get("acepta")) {
      setError({ campo: "acepta", texto: "Marca la casilla para que podamos guardar tu correo." });
      return;
    }
    setError(null);
    setEstado("enviando");
    try {
      const r = await fetch("/api/lista-espera", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ correo, acepta: true, origen: leerOrigen(), sitio_web: datos.get("sitio_web") }),
      });
      if (r.ok) return setEstado("guardado");
      setError({ campo: r.status === 400 ? "correo" : undefined, texto: ERRORES[r.status] ?? "No pudimos guardar tu correo. Intenta de nuevo en un momento." });
    } catch {
      setError({ texto: "No hay conexión. Revisa tu internet y vuelve a intentarlo." });
    }
    setEstado("listo");
  }

  if (estado === "guardado") {
    return (
      <div role="status" className="rounded-2xl bg-noche p-6">
        <p className="cifra text-2xl text-sol">Listo, estás en la lista</p>
        <p className="mt-2">Te escribiremos cuando la app esté disponible.</p>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} noValidate>
      <label htmlFor={`${id}-correo`} className="mb-2 block font-semibold">Tu correo</label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          ref={correoRef} id={`${id}-correo`} name="correo" type="email" autoComplete="email" inputMode="email" required maxLength={254}
          placeholder="nombre@correo.com" className="campo"
          aria-invalid={error?.campo === "correo" || undefined} aria-describedby={error ? `${id}-error` : undefined}
        />
        <button className="boton shrink-0" disabled={estado === "enviando"}>{estado === "enviando" ? "Guardando…" : "Avísame"}</button>
      </div>
      <div className="absolute left-[-9999px]" aria-hidden="true">
        <label>No llenes este campo<input name="sitio_web" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <label className="mt-4 flex items-start gap-3">
        <input
          type="checkbox" name="acepta" required className="mt-0.5 size-6 shrink-0 accent-sol"
          aria-invalid={error?.campo === "acepta" || undefined} aria-describedby={error ? `${id}-error` : undefined}
        />
        <span>
          Tengo 18 años o más y acepto que guarden mi correo para avisarme del lanzamiento, según la{" "}
          <Link href="/privacidad" className="font-semibold underline underline-offset-4">política de privacidad</Link>.
        </span>
      </label>
      <p id={`${id}-error`} role="alert" className="mt-3 min-h-6 font-semibold text-sol">{error?.texto}</p>
    </form>
  );
}
