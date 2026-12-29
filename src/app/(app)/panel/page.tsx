import type { Metadata } from "next";
import Link from "next/link";
import { Calculadora } from "@/componentes/Calculadora";
import { textoPrueba } from "@/lib/acceso/prueba";
import { exigirCuentaLista } from "@/lib/servidor/sesion";

export const metadata: Metadata = { title: "Panel" };

export default async function Panel() {
  const { cuenta } = await exigirCuentaLista("/panel");
  const prueba = textoPrueba(cuenta.prueba_hasta);
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
      <div>
        <h1 className="text-4xl sm:text-5xl">Hola{cuenta.nombre ? `, ${cuenta.nombre}` : ""}</h1>
        <div className="mt-6 rounded-2xl bg-noche-2 p-5">
          {prueba ? (
            <>
              <p className="cifra text-xl text-sol">Tienes Pro de prueba</p>
              <p className="mt-1">Te {prueba.dias === 1 ? "queda 1 día" : `quedan ${prueba.dias} días`}, hasta el {prueba.fecha}. Después pasas a Gratis sin pagar nada.</p>
            </>
          ) : (
            <>
              <p className="cifra text-xl text-turquesa">Plan Gratis</p>
              <p className="mt-1">Tu prueba de Pro terminó. Todo lo del plan Gratis sigue disponible.</p>
            </>
          )}
        </div>
        <p className="mt-6 max-w-[44ch] text-lg text-suave">
          Muy pronto aquí vas a anotar tus gastos y tus pagos fijos, y la app hará la cuenta con tus números reales.
          Mientras tanto, prueba la calculadora.
        </p>
        <Link href="/cuenta" className="mt-4 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Ver mi cuenta</Link>
      </div>
      <Calculadora />
    </div>
  );
}
