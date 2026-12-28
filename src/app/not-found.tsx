import Link from "next/link";

export default function NoEncontrada() {
  return (
    <main id="contenido" className="marco grid min-h-dvh content-center justify-items-start gap-6">
      <h1 className="text-5xl">Esta página no existe</h1>
      <p className="text-lg text-suave">El enlace puede estar mal escrito o la página cambió de lugar.</p>
      <Link href="/" className="boton">Ir al inicio</Link>
    </main>
  );
}
