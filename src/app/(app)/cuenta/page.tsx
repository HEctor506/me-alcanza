import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FormContrasena, FormCorreo, FormEliminar, FormNombre } from "@/componentes/acceso/Formularios";
import { BotonEnviar } from "@/componentes/acceso/Campos";
import { CancelarRenovacion } from "@/componentes/pagos/CancelarRenovacion";
import { Precios } from "@/componentes/pagos/Precios";
import { sitio } from "@/config/sitio";
import { textoPrueba } from "@/lib/acceso/prueba";
import { cerrarSesion } from "@/lib/servidor/acciones-acceso";
import { configFreemius } from "@/lib/servidor/freemius";
import { cuentaActual, exigirUsuario, miSuscripcion } from "@/lib/servidor/sesion";
import { clienteSupabase } from "@/lib/servidor/supabase";

export const metadata: Metadata = { title: "Mi cuenta" };

const fechaLarga = (t: string | null) =>
  t ? new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Guayaquil" }).format(new Date(t)) : "";

function Seccion({ id, titulo, children, peligro }: { id: string; titulo: string; children: React.ReactNode; peligro?: boolean }) {
  return (
    <section aria-labelledby={id} className={`grid gap-4 border-t py-8 md:grid-cols-[14rem_1fr] md:gap-10 ${peligro ? "border-coral" : "border-linea"}`}>
      <h2 id={id} className={`text-2xl ${peligro ? "text-coral" : ""}`}>{titulo}</h2>
      <div className="max-w-md space-y-4">{children}</div>
    </section>
  );
}

/** No exige haber aceptado la privacidad vigente: quien no la acepta debe poder eliminar su cuenta. */
export default async function MiCuenta({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirUsuario("/cuenta");
  const [cuenta, { data }, p, suscripcion] = await Promise.all([cuentaActual(), (await clienteSupabase()).auth.getUser(), searchParams, miSuscripcion()]);
  if (!cuenta || !data.user) redirect("/auth/salir");

  const proveedores = new Set(data.user.identities?.map((i) => i.provider));
  const prueba = textoPrueba(cuenta.prueba_hasta);
  // Del servidor de Supabase y no del token de la sesión: así se ve el correo nuevo apenas se confirma.
  const correo = data.user.email ?? "";
  const pendiente = data.user.new_email && data.user.new_email !== correo ? data.user.new_email : null;

  return (
    <>
      <h1 className="text-4xl sm:text-5xl">Mi cuenta</h1>

      <div className="mt-8">
        <Seccion id="t-perfil" titulo="Perfil">
          {proveedores.has("google") && <p className="text-suave">Conectado con Google.</p>}
          <FormNombre nombre={cuenta.nombre} />
        </Seccion>

        <Seccion id="t-correo" titulo="Correo">
          {p.correo === "cambiado" && !pendiente && <p role="status" className="font-semibold text-turquesa">Listo: cambiamos tu correo.</p>}
          <div>
            <p className="font-semibold">Tu correo</p>
            <p className="break-all text-suave">{correo}</p>
          </div>
          {pendiente && (
            <div role="status" className="rounded-2xl bg-noche p-4">
              <p>Falta confirmar el cambio a <strong className="break-all">{pendiente}</strong>. Abre el enlace que te enviamos.</p>
              <p className="mt-1 text-sm text-suave">Mientras no lo confirmes, sigues entrando con tu correo actual.</p>
            </div>
          )}
          {proveedores.has("google") && <p className="text-sm text-suave">Si cambias el correo, puedes seguir entrando con el mismo Google.</p>}
          <FormCorreo tieneContrasena={proveedores.has("email")} />
        </Seccion>

        <Seccion id="t-plan" titulo="Plan">
          {p.pago === "listo" && <p role="status" className="font-semibold text-turquesa">¡Gracias! Tu pago quedó listo.</p>}
          {p.pago === "pendiente" && !suscripcion?.vigente && (
            <p role="status" className="font-semibold text-sol">Estamos confirmando tu pago con Freemius. Puede tardar unos minutos: vuelve a abrir esta página.</p>
          )}
          {p.pago === "error" && <p role="alert" className="font-semibold text-coral">No pudimos abrir la página de pago. Intenta de nuevo en un momento.</p>}
          {cuenta.rol === "admin" ? (
            <p>Pro de administrador: todas las funciones, sin vencimiento ni pago.</p>
          ) : suscripcion?.vigente ? (
            <>
              <p>
                Pro {suscripcion.ciclo === "anual" ? "anual" : suscripcion.ciclo === "mensual" ? "mensual" : "de por vida"}.{" "}
                {suscripcion.renovacion_cancelada
                  ? `Cancelaste la renovación: sigues con Pro hasta el ${fechaLarga(suscripcion.vence_en)} y no se te cobrará más.`
                  : suscripcion.proximo_pago ? `Se renueva el ${fechaLarga(suscripcion.proximo_pago)}.` : ""}
              </p>
              {!suscripcion.renovacion_cancelada && suscripcion.ciclo !== "unico" && <CancelarRenovacion hasta={suscripcion.vence_en && fechaLarga(suscripcion.vence_en)} />}
            </>
          ) : (
            <>
              {prueba ? (
                <p>Pro de prueba hasta el {prueba.fecha}. Después pasas a Gratis automáticamente: no pedimos tarjeta, así que no se cobra nada.</p>
              ) : (
                <p>Gratis.{configFreemius() ? "" : " Los planes de pago llegan pronto."}</p>
              )}
              {configFreemius() && <Precios />}
            </>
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
