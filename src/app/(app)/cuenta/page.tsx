import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FormContrasena, FormEliminar, FormNombre } from "@/componentes/acceso/Formularios";
import { BotonEnviar } from "@/componentes/acceso/Campos";
import { sitio } from "@/config/sitio";
import { textoPrueba } from "@/lib/acceso/prueba";
import { cerrarSesion } from "@/lib/servidor/acciones-acceso";
import { cuentaActual, exigirUsuario } from "@/lib/servidor/sesion";
import { clienteSupabase } from "@/lib/servidor/supabase";

export const metadata: Metadata = { title: "Mi cuenta" };

function Seccion({ id, titulo, children, peligro }: { id: string; titulo: string; children: React.ReactNode; peligro?: boolean }) {
  return (
    <section aria-labelledby={id} className={`grid gap-4 border-t py-8 md:grid-cols-[14rem_1fr] md:gap-10 ${peligro ? "border-coral" : "border-linea"}`}>
      <h2 id={id} className={`text-2xl ${peligro ? "text-coral" : ""}`}>{titulo}</h2>
      <div className="max-w-md space-y-4">{children}</div>
    </section>
  );
}

/** No exige haber aceptado la privacidad vigente: quien no la acepta debe poder eliminar su cuenta. */
export default async function MiCuenta() {
  const usuario = await exigirUsuario("/cuenta");
  const [cuenta, { data }] = await Promise.all([cuentaActual(), (await clienteSupabase()).auth.getUser()]);
  if (!cuenta || !data.user) redirect("/auth/salir");

  const proveedores = new Set(data.user.identities?.map((i) => i.provider));
  const prueba = textoPrueba(cuenta.prueba_hasta);

  return (
    <>
      <h1 className="text-4xl sm:text-5xl">Mi cuenta</h1>

      <div className="mt-8">
        <Seccion id="t-perfil" titulo="Perfil">
          <div>
            <p className="font-semibold">Correo</p>
            <p className="break-all text-suave">{usuario.correo}</p>
            {proveedores.has("google") && <p className="mt-1 text-sm text-suave">Conectado con Google.</p>}
          </div>
          <FormNombre nombre={cuenta.nombre} />
        </Seccion>

        <Seccion id="t-plan" titulo="Plan">
          {cuenta.rol === "admin" ? (
            <p>Pro de administrador: todas las funciones, sin vencimiento ni pago.</p>
          ) : prueba ? (
            <p>Pro de prueba hasta el {prueba.fecha}. Después pasas a Gratis automáticamente: no pedimos tarjeta, así que no se cobra nada.</p>
          ) : (
            <p>Gratis. Los planes de pago llegan pronto.</p>
          )}
        </Seccion>

        <Seccion id="t-contrasena" titulo="Contraseña">
          {!proveedores.has("email") && <p className="text-suave">Entras con Google. Si creas una contraseña, también podrás entrar con tu correo.</p>}
          <FormContrasena tieneContrasena={proveedores.has("email")} />
        </Seccion>

        <Seccion id="t-sesion" titulo="Sesión">
          <form action={cerrarSesion} className="flex flex-wrap gap-3">
            <BotonEnviar enviando="Cerrando…" className="boton">Cerrar sesión</BotonEnviar>
          </form>
          <form action={cerrarSesion}>
            <input type="hidden" name="alcance" value="todos" />
            <BotonEnviar enviando="Cerrando…" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              Cerrar sesión en todos mis dispositivos
            </BotonEnviar>
          </form>
        </Seccion>

        <Seccion id="t-datos" titulo="Tus datos">
          <p className="text-suave">
            Para pedir una copia o corregir algo, escríbenos a{" "}
            <a href={`mailto:${sitio.correo}`} className="font-semibold text-tinta underline underline-offset-4">{sitio.correo}</a> desde el correo de tu cuenta.
          </p>
        </Seccion>

        <Seccion id="t-eliminar" titulo="Eliminar cuenta" peligro>
          <p>Se borran tu cuenta y todo lo que guardaste. No se puede deshacer.</p>
          <FormEliminar />
        </Seccion>
      </div>
    </>
  );
}
