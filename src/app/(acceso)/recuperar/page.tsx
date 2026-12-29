import type { Metadata } from "next";
import Link from "next/link";
import { FormRecuperar } from "@/componentes/acceso/Formularios";
import { Tarjeta } from "@/componentes/acceso/Tarjeta";

export const metadata: Metadata = { title: "Recuperar contraseña" };

export default function Recuperar() {
  return (
    <Tarjeta
      titulo="Recupera tu contraseña"
      bajada="Te enviamos un enlace para crear una nueva."
      pie={<>Si entras con Google no necesitas contraseña: <Link href="/entrar" className="inline-flex min-h-11 items-center font-semibold text-tinta underline underline-offset-4">vuelve a entrar</Link></>}
    >
      <FormRecuperar />
    </Tarjeta>
  );
}
