import type { Metadata } from "next";
import { Panel } from "@/componentes/panel/Panel";
import { textoPrueba } from "@/lib/acceso/prueba";
import { hoyEnEcuador } from "@/lib/calculo/fechas";
import type { Datos } from "@/lib/panel";
import { exigirCuentaLista } from "@/lib/servidor/sesion";
import { clienteSupabase } from "@/lib/servidor/supabase";

export const metadata: Metadata = { title: "Panel" };

export default async function PaginaPanel() {
  const { usuario, cuenta } = await exigirCuentaLista("/panel");
  const { data, error } = await (await clienteSupabase()).rpc("mis_datos");
  if (error) throw new Error(`mis_datos falló: ${error.code ?? "sin código"}`);
  const prueba = textoPrueba(cuenta.prueba_hasta);
  const plan = cuenta.rol === "admin" ? "Pro (administrador)"
    : prueba ? `Pro de prueba, ${prueba.dias === 1 ? "queda 1 día" : `quedan ${prueba.dias} días`} (hasta el ${prueba.fecha})`
      : cuenta.plan === "pro" ? "Pro" : "Gratis";
  return (
    <Panel datos={data as Datos} hoy={hoyEnEcuador()} pro={cuenta.plan === "pro"}
      cuenta={{ nombre: cuenta.nombre, correo: usuario.correo, plan, admin: cuenta.rol === "admin" }} />
  );
}
