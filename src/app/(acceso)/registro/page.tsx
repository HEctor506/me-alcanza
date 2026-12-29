import type { Metadata } from "next";
import Link from "next/link";
import { AccesoGoogle } from "@/componentes/acceso/AccesoGoogle";
import { FormRegistro } from "@/componentes/acceso/Formularios";
import { Tarjeta } from "@/componentes/acceso/Tarjeta";
import { sitio } from "@/config/sitio";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function Registro() {
  return (
    <Tarjeta
      titulo="Crea tu cuenta"
      bajada={`Empiezas con ${sitio.diasDePrueba} días de Pro gratis. No pedimos tarjeta.`}
      pie={<>¿Ya tienes cuenta? <Link href="/entrar" className="inline-flex min-h-11 items-center font-semibold text-tinta underline underline-offset-4">Entra</Link></>}
    >
      <div className="space-y-5">
        <AccesoGoogle siguiente="/panel" nota="Si entras con Google, después te pediremos confirmar tu edad y aceptar la política de privacidad." />
        <FormRegistro />
      </div>
    </Tarjeta>
  );
}
