"use client";
import { useState } from "react";
import { enlaceAChrome } from "@/lib/acceso/navegador-integrado";

/** Explica cómo salir del navegador de TikTok, Instagram, etc. para poder entrar con Google. */
export function AbrirFuera({ app, android }: { app: string; android: boolean }) {
  const [copia, setCopia] = useState<{ ok: boolean; url: string } | null>(null);

  async function copiar() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopia({ ok: true, url });
    } catch {
      // Algunas apps no dejan usar el portapapeles: se muestra el enlace para copiarlo a mano.
      setCopia({ ok: false, url });
    }
  }

  return (
    <div role="note" aria-labelledby="t-abrir-fuera" className="rounded-2xl border border-sol p-5">
      <p id="t-abrir-fuera" className="cifra text-lg text-sol">Estás dentro de {app}</p>
      <p className="mt-2">
        Google no deja entrar desde el navegador de {app}. Abre esta página en {android ? "Chrome" : "Safari o Chrome"}:
      </p>
      {android ? (
        <button type="button" onClick={() => window.location.assign(enlaceAChrome(window.location.href))} className="boton mt-4 w-full">
          Abrir en Chrome
        </button>
      ) : (
        <ol className="mt-3 list-decimal space-y-1 pl-5">
          <li>Toca los tres puntos <span aria-hidden="true">(···)</span> o el botón de compartir.</li>
          <li>Elige <strong>Abrir en el navegador</strong> o <strong>Abrir en Safari</strong>.</li>
        </ol>
      )}
      <button type="button" onClick={copiar} className="mt-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
        Copiar el enlace
      </button>
      <p role="status" className="text-sm">
        {copia?.ok && "Enlace copiado. Pégalo en tu navegador."}
        {copia && !copia.ok && <>Copia este enlace: <span className="select-all break-all">{copia.url}</span></>}
      </p>
      <p className="mt-2 text-sm text-suave">También puedes entrar aquí mismo con tu correo y contraseña.</p>
    </div>
  );
}
