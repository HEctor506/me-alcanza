import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/componentes/panel/Panel";
import { textoPrueba } from "@/lib/acceso/prueba";
import { hoyEnEcuador } from "@/lib/calculo/fechas";
import type { Datos } from "@/lib/panel";
import { exigirCuentaLista } from "@/lib/servidor/sesion";
import { clienteSupabase } from "@/lib/servidor/supabase";

export const metadata: Metadata = { title: "Panel" };

export default async function PaginaPanel() {
  const { cuenta } = await exigirCuentaLista("/panel");
  const { data, error } = await (await clienteSupabase()).rpc("mis_datos");
  if (error) throw new Error(`mis_datos falló: ${error.code ?? "sin código"}`);
  const prueba = textoPrueba(cuenta.prueba_hasta);
  return (
    <>
      <h1 className="text-4xl sm:text-5xl">Hola{cuenta.nombre ? `, ${cuenta.nombre}` : ""}</h1>
      <p className="mt-2 text-suave">
        {cuenta.rol === "admin" ? "Pro de administrador: todas las funciones, sin vencimiento ni pago."
          : prueba ? `Tienes Pro de prueba: te ${prueba.dias === 1 ? "queda 1 día" : `quedan ${prueba.dias} días`}, hasta el ${prueba.fecha}.`
          : cuenta.plan === "pro" ? "Plan Pro." : "Plan Gratis."}
        {cuenta.plan === "gratis" && <> <Link href="/cuenta#t-plan" className="font-semibold text-tinta underline underline-offset-4">Pasar a Pro</Link></>}
      </p>
      <Panel datos={data as Datos} hoy={hoyEnEcuador()} pro={cuenta.plan === "pro"} />
    </>
  );
}
