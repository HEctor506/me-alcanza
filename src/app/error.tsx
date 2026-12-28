"use client";

export default function ErrorDePagina({ reset }: { reset: () => void }) {
  return (
    <main id="contenido" className="marco grid min-h-dvh content-center justify-items-start gap-6">
      <h1 className="text-5xl">Algo falló al cargar la página</h1>
      <p className="text-lg text-suave">Vuelve a intentarlo. Si sigue igual, espera unos minutos.</p>
      <button className="boton" onClick={reset}>Reintentar</button>
    </main>
  );
}
