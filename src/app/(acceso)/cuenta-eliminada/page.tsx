import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Cuenta eliminada" };

export default function CuentaEliminada() {
  return (
    <>
      <h1 className="text-4xl sm:text-5xl">Tu cuenta se eliminó</h1>
      <p className="mt-4 text-lg text-suave">Borramos tu cuenta y todos sus datos. Gracias por probar la app.</p>
      <Link href="/" className="boton mt-8">Ir al inicio</Link>
    </>
  );
}
