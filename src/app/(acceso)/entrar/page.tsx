import type { Metadata } from "next";
import Link from "next/link";
import { AccesoGoogle } from "@/componentes/acceso/AccesoGoogle";
import { FormEntrar } from "@/componentes/acceso/Formularios";
import { leerParametro, Tarjeta, type Parametros } from "@/componentes/acceso/Tarjeta";
import { siguienteSeguro } from "@/lib/acceso/rutas";

export const metadata: Metadata = { title: "Entrar" };

const ERRORES: Record<string, string> = {
  google: "No pudimos entrar con Google. Intenta otra vez o usa tu correo.",
  cancelado: "Cancelaste el inicio con Google. Puedes intentarlo de nuevo o usar tu correo.",
};

export default async function Entrar({ searchParams }: { searchParams: Parametros }) {
  const p = await searchParams;
  const siguiente = siguienteSeguro(leerParametro(p.siguiente));
  const error = ERRORES[leerParametro(p.error) ?? ""];
  return (
    <Tarjeta
      titulo="Entra a tu cuenta"
      pie={<>¿No tienes cuenta? <Link href="/registro" className="inline-flex min-h-11 items-center font-semibold text-tinta underline underline-offset-4">Crea una gratis</Link></>}
    >
      {error && <p role="alert" className="mb-5 rounded-xl border border-coral p-4 font-semibold">{error}</p>}
      <div className="space-y-5">
        <AccesoGoogle siguiente={siguiente} />
        <FormEntrar siguiente={siguiente} />
      </div>
    </Tarjeta>
  );
}
