import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormBienvenida } from "@/componentes/acceso/Formularios";
import { leerParametro, Tarjeta, type Parametros } from "@/componentes/acceso/Tarjeta";
import { siguienteSeguro } from "@/lib/acceso/rutas";
import { cuentaActual, exigirUsuario } from "@/lib/servidor/sesion";

export const metadata: Metadata = { title: "Bienvenida" };

/** Se pide al entrar con Google por primera vez y cada vez que cambia la política de privacidad. */
export default async function Bienvenida({ searchParams }: { searchParams: Parametros }) {
  const siguiente = siguienteSeguro(leerParametro((await searchParams).siguiente));
  await exigirUsuario("/bienvenida");
  const cuenta = await cuentaActual();
  if (!cuenta) redirect("/auth/salir");
  if (cuenta.aceptoPrivacidadVigente) redirect(siguiente);

  const nueva = cuenta.privacidad !== null;
  return (
    <Tarjeta
      titulo={nueva ? "Actualizamos la privacidad" : `Hola${cuenta.nombre ? `, ${cuenta.nombre}` : ""}`}
      bajada={nueva ? "Léela y acéptala para seguir usando la app." : "Un paso más antes de empezar."}
      pie={<>¿Prefieres no aceptar? Puedes <Link href="/cuenta" className="inline-flex min-h-11 items-center font-semibold text-tinta underline underline-offset-4">eliminar tu cuenta</Link>.</>}
    >
      <FormBienvenida siguiente={siguiente} pedirNombre={!cuenta.nombre} />
    </Tarjeta>
  );
}
