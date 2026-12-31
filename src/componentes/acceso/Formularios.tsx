"use client";
import Link from "next/link";
import { useActionState, useId } from "react";
import {
  aceptarPrivacidad, cambiarContrasena, cambiarCorreo, cambiarNombre, confirmarEnlace, eliminarCuenta, entrar, guardarNuevaContrasena,
  recuperar, reenviarConfirmacion, registrarse, type Estado,
} from "@/lib/servidor/acciones-acceso";
import { LARGO_CONTRASENA } from "@/lib/acceso/contrasena";
import { Aviso, BotonEnviar, Campo, CampoContrasena, Casilla, MensajeError } from "./Campos";

const AYUDA_CONTRASENA = `Mínimo ${LARGO_CONTRASENA.min} caracteres.`;
const Privacidad = () => <Link href="/privacidad" target="_blank" className="font-semibold underline underline-offset-4">política de privacidad</Link>;

/** Botón para pedir otra vez el correo de confirmación. */
function Reenviar({ correo }: { correo: string }) {
  const [estado, accion] = useActionState(reenviarConfirmacion, undefined);
  if (estado?.aviso === "reenviado") return <p className="font-semibold text-turquesa">Te enviamos otro enlace.</p>;
  return (
    <form action={accion}>
      <input type="hidden" name="correo" value={correo} />
      <BotonEnviar enviando="Enviando…" className="min-h-11 font-semibold underline underline-offset-4">Enviar el enlace otra vez</BotonEnviar>
      {estado?.error && <p role="alert" className="mt-1 font-semibold text-coral">{estado.error}</p>}
    </form>
  );
}

function RevisaTuCorreo({ correo, titulo = "Revisa tu correo" }: { correo: string; titulo?: string }) {
  return (
    <Aviso titulo={titulo}>
      <p>Te enviamos un enlace a <strong className="break-all">{correo}</strong> para activar tu cuenta.</p>
      <p className="text-suave">Si no llega en unos minutos, busca en spam o en promociones.</p>
      <Reenviar correo={correo} />
    </Aviso>
  );
}

export function FormEntrar({ siguiente }: { siguiente: string }) {
  const id = useId();
  const [estado, accion] = useActionState(entrar, undefined);
  if (estado?.aviso === "sin_confirmar" && estado.correo) return <RevisaTuCorreo correo={estado.correo} titulo="Primero confirma tu correo" />;
  return (
    <form action={accion} className="space-y-4" noValidate>
      <input type="hidden" name="siguiente" value={siguiente} />
      <Campo etiqueta="Correo" name="correo" type="email" autoComplete="email" inputMode="email" required maxLength={254}
        defaultValue={estado?.valores?.correo} invalido={estado?.campo === "correo"} idError={`${id}-e`} />
      <CampoContrasena etiqueta="Contraseña" name="contrasena" autoComplete="current-password" required
        invalido={estado?.campo === "contrasena" || Boolean(estado?.error && !estado.campo)} idError={`${id}-e`} />
      <Link href="/recuperar" className="inline-flex min-h-11 items-center text-suave underline underline-offset-4 hover:text-tinta">¿Olvidaste tu contraseña?</Link>
      <MensajeError id={`${id}-e`} texto={estado?.error} />
      <BotonEnviar enviando="Entrando…">Entrar</BotonEnviar>
    </form>
  );
}

export function FormRegistro() {
  const id = useId();
  const [estado, accion] = useActionState(registrarse, undefined);
  if (estado?.aviso === "confirmar" && estado.correo) return <RevisaTuCorreo correo={estado.correo} />;
  const err = (campo: string) => estado?.campo === campo;
  return (
    <form action={accion} className="space-y-4" noValidate>
      <Campo etiqueta="Tu nombre (opcional)" name="nombre" autoComplete="given-name" maxLength={60} defaultValue={estado?.valores?.nombre}
        invalido={err("nombre")} idError={`${id}-e`} />
      <Campo etiqueta="Correo" name="correo" type="email" autoComplete="email" inputMode="email" required maxLength={254}
        defaultValue={estado?.valores?.correo} invalido={err("correo")} idError={`${id}-e`} />
      <CampoContrasena etiqueta="Contraseña" ayuda={AYUDA_CONTRASENA} name="contrasena" autoComplete="new-password" required
        minLength={LARGO_CONTRASENA.min} invalido={err("contrasena")} idError={`${id}-e`} />
      <Casilla name="acepta" value="si" required invalido={err("acepta")} idError={`${id}-e`}>
        Tengo 18 años o más y acepto la <Privacidad />.
      </Casilla>
      <MensajeError id={`${id}-e`} texto={estado?.error} />
      <BotonEnviar enviando="Creando tu cuenta…">Crear cuenta</BotonEnviar>
    </form>
  );
}

export function FormRecuperar() {
  const id = useId();
  const [estado, accion] = useActionState(recuperar, undefined);
  if (estado?.aviso === "enviado") {
    return (
      <Aviso titulo="Revisa tu correo">
        <p>Si hay una cuenta con <strong className="break-all">{estado.correo}</strong>, te llegará un enlace para crear una contraseña nueva.</p>
        <p className="text-suave">El enlace vence en una hora. Si no llega, busca en spam.</p>
      </Aviso>
    );
  }
  return (
    <form action={accion} className="space-y-4" noValidate>
      <Campo etiqueta="Correo de tu cuenta" name="correo" type="email" autoComplete="email" inputMode="email" required maxLength={254}
        defaultValue={estado?.valores?.correo} invalido={estado?.campo === "correo"} idError={`${id}-e`} />
      <MensajeError id={`${id}-e`} texto={estado?.error} />
      <BotonEnviar enviando="Enviando…">Enviarme el enlace</BotonEnviar>
    </form>
  );
}

export function FormConfirmar({ datos, boton }: { datos: Record<string, string>; boton: string }) {
  const id = useId();
  const [estado, accion] = useActionState(confirmarEnlace, undefined);
  if (estado?.aviso === "falta_otro_correo") return <FaltaOtroCorreo />;
  return (
    <form action={accion} className="space-y-4">
      {Object.entries(datos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <MensajeError id={`${id}-e`} texto={estado?.error} />
      {estado?.error ? (
        <Link href="/entrar" className="boton w-full">Ir a entrar</Link>
      ) : (
        <BotonEnviar enviando="Confirmando…">{boton}</BotonEnviar>
      )}
    </form>
  );
}

/** Con "Secure email change" de Supabase llega un enlace al correo actual y otro al nuevo: hay que abrir los dos. */
export function FaltaOtroCorreo() {
  return (
    <Aviso titulo="Falta un paso">
      <p>Listo con este correo. Ahora abre el enlace que te enviamos al otro (al actual o al nuevo, el que te falte).</p>
      <p className="text-suave">El cambio se hace cuando confirmes los dos. Mientras tanto sigues entrando con tu correo de siempre.</p>
    </Aviso>
  );
}

export function FormNuevaContrasena() {
  const id = useId();
  const [estado, accion] = useActionState(guardarNuevaContrasena, undefined);
  return (
    <form action={accion} className="space-y-4" noValidate>
      <CampoContrasena etiqueta="Contraseña nueva" ayuda={AYUDA_CONTRASENA} name="contrasena" autoComplete="new-password" required
        minLength={LARGO_CONTRASENA.min} invalido={estado?.campo === "contrasena"} idError={`${id}-e`} />
      <MensajeError id={`${id}-e`} texto={estado?.error} />
      <BotonEnviar enviando="Guardando…">Guardar y entrar</BotonEnviar>
    </form>
  );
}

export function FormBienvenida({ siguiente, pedirNombre }: { siguiente: string; pedirNombre: boolean }) {
  const id = useId();
  const [estado, accion] = useActionState(aceptarPrivacidad, undefined);
  return (
    <form action={accion} className="space-y-4" noValidate>
      <input type="hidden" name="siguiente" value={siguiente} />
      {pedirNombre && <Campo etiqueta="¿Cómo te llamas? (opcional)" name="nombre" autoComplete="given-name" maxLength={60} defaultValue={estado?.valores?.nombre} />}
      <Casilla name="acepta" value="si" required invalido={estado?.campo === "acepta"} idError={`${id}-e`}>
        Tengo 18 años o más y acepto la <Privacidad />.
      </Casilla>
      <MensajeError id={`${id}-e`} texto={estado?.error} />
      <BotonEnviar enviando="Guardando…">Continuar</BotonEnviar>
    </form>
  );
}

// ---------- Mi cuenta ----------

function Guardado({ estado }: { estado: Estado }) {
  return estado?.aviso ? <p role="status" className="font-semibold text-turquesa">{estado.aviso}</p> : null;
}

export function FormNombre({ nombre }: { nombre: string | null }) {
  const id = useId();
  const [estado, accion] = useActionState(cambiarNombre, undefined);
  return (
    <form action={accion} className="space-y-3" noValidate>
      <Campo etiqueta="Nombre" name="nombre" autoComplete="given-name" maxLength={60} defaultValue={estado?.valores?.nombre ?? nombre ?? ""}
        invalido={estado?.campo === "nombre"} idError={`${id}-e`} />
      <MensajeError id={`${id}-e`} texto={estado?.error} />
      <Guardado estado={estado} />
      <BotonEnviar enviando="Guardando…" className="boton">Guardar nombre</BotonEnviar>
    </form>
  );
}

export function FormCorreo({ tieneContrasena }: { tieneContrasena: boolean }) {
  const id = useId();
  const [estado, accion] = useActionState(cambiarCorreo, undefined);
  if (estado?.aviso === "correo_enviado" && estado.correo) {
    return (
      <Aviso titulo="Revisa tu correo nuevo">
        <p>Te enviamos un enlace a <strong className="break-all">{estado.correo}</strong>. El cambio se hace cuando lo abras.</p>
        <p className="text-suave">Si también te llega un enlace a tu correo actual, ábrelo: por seguridad a veces hay que confirmar en los dos.</p>
        <p className="text-suave">Si no llega en unos minutos, busca en spam o en promociones.</p>
      </Aviso>
    );
  }
  return (
    <form action={accion} className="space-y-3" noValidate>
      <Campo etiqueta="Correo nuevo" name="correo" type="email" autoComplete="email" inputMode="email" required maxLength={254}
        defaultValue={estado?.valores?.correo} invalido={estado?.campo === "correo"} idError={`${id}-e`} />
      {tieneContrasena && (
        <CampoContrasena etiqueta="Tu contraseña" ayuda="Para confirmar que eres tú." name="actual" autoComplete="current-password" required
          invalido={estado?.campo === "actual"} idError={`${id}-e`} />
      )}
      <MensajeError id={`${id}-e`} texto={estado?.error} />
      <BotonEnviar enviando="Enviando…" className="boton">Cambiar correo</BotonEnviar>
    </form>
  );
}

export function FormContrasena({ tieneContrasena }: { tieneContrasena: boolean }) {
  const id = useId();
  const [estado, accion] = useActionState(cambiarContrasena, undefined);
  return (
    <form action={accion} className="space-y-3" noValidate>
      {tieneContrasena && (
        <CampoContrasena etiqueta="Contraseña actual" name="actual" autoComplete="current-password" required
          invalido={estado?.campo === "actual"} idError={`${id}-e`} />
      )}
      <CampoContrasena etiqueta={tieneContrasena ? "Contraseña nueva" : "Contraseña"} ayuda={AYUDA_CONTRASENA} name="contrasena"
        autoComplete="new-password" required minLength={LARGO_CONTRASENA.min} invalido={estado?.campo === "contrasena"} idError={`${id}-e`} />
      <MensajeError id={`${id}-e`} texto={estado?.error} />
      <Guardado estado={estado} />
      <BotonEnviar enviando="Guardando…" className="boton">{tieneContrasena ? "Cambiar contraseña" : "Crear contraseña"}</BotonEnviar>
    </form>
  );
}

export function FormEliminar() {
  const id = useId();
  const [estado, accion] = useActionState(eliminarCuenta, undefined);
  return (
    <form action={accion} className="space-y-3" noValidate>
      <Campo etiqueta="Para confirmar, escribe ELIMINAR" name="confirmacion" autoComplete="off" autoCapitalize="characters" spellCheck={false} required
        invalido={estado?.campo === "confirmacion"} idError={`${id}-e`} />
      <MensajeError id={`${id}-e`} texto={estado?.error} />
      <BotonEnviar enviando="Eliminando…" className="boton bg-coral! hover:bg-[#ffb3a5]!">Eliminar mi cuenta para siempre</BotonEnviar>
    </form>
  );
}
