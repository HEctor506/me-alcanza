import type { Metadata } from "next";
import { FormNuevaContrasena } from "@/componentes/acceso/Formularios";
import { Tarjeta } from "@/componentes/acceso/Tarjeta";
import { exigirUsuario } from "@/lib/servidor/sesion";

export const metadata: Metadata = { title: "Contraseña nueva" };

export default async function NuevaContrasena() {
  const usuario = await exigirUsuario("/nueva-contrasena");
  return (
    <Tarjeta titulo="Crea una contraseña nueva" bajada={usuario.correo ? <>Para <span className="break-all">{usuario.correo}</span>.</> : undefined}>
      <FormNuevaContrasena />
    </Tarjeta>
  );
}
