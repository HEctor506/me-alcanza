"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { sitio } from "@/config/sitio";
import { siguienteSeguro } from "@/lib/acceso/rutas";
import {
  esquemaCorreo, esquemaEntrar, esquemaEnlace, esquemaNombre, esquemaNuevaContrasena, esquemaRegistroCuenta, LARGO_CONTRASENA,
} from "@/lib/validacion";
import { huellaCorreo, huellaDe, registrarError } from "./peticion";
import { clienteAdmin, clienteSupabase, origenPeticion, SinAcceso } from "./supabase";

export type Estado = {
  error?: string;
  campo?: string;
  aviso?: string;
  correo?: string;
  /** Lo que la persona escribió (nunca la contraseña), para no borrárselo si hay un error. */
  valores?: { correo?: string; nombre?: string };
} | undefined;

type ErrorAuth = { code?: string; status?: number; message?: string } | null;

const MENSAJES: Record<string, string> = {
  invalid_credentials: "Correo o contraseña incorrectos.",
  weak_password: "Esa contraseña es muy fácil de adivinar. Usa una más larga o mezcla letras, números y símbolos.",
  same_password: "La contraseña nueva tiene que ser distinta de la actual.",
  over_email_send_rate_limit: "Ya enviamos varios correos. Espera unos minutos antes de pedir otro.",
  over_request_rate_limit: "Hubo muchos intentos. Espera unos minutos y prueba de nuevo.",
  otp_expired: "El enlace venció o ya se usó. Pide uno nuevo.",
  signup_disabled: "El registro está cerrado por ahora.",
  email_address_invalid: "Ese correo no es válido. Revisa que esté bien escrito.",
  user_banned: `Esta cuenta está suspendida. Escríbenos a ${sitio.correo}.`,
  reauthentication_needed: "Por seguridad, cierra sesión, vuelve a entrar y repite el cambio.",
  email_exists: "Ese correo ya tiene una cuenta en ¿Me alcanza?. Usa otro.",
  email_address_not_authorized: `Por ahora no podemos enviar correos a esa dirección. Escríbenos a ${sitio.correo} y lo cambiamos por ti.`,
};
const FALLO = "Algo falló. Intenta de nuevo en un momento.";
const CONTRASENA_CORTA = `La contraseña debe tener al menos ${LARGO_CONTRASENA.min} caracteres.`;

function traducir(donde: string, e: ErrorAuth): string {
  if (e?.code && MENSAJES[e.code]) return MENSAJES[e.code]!;
  if (e?.status === 429) return MENSAJES.over_request_rate_limit!;
  registrarError(donde, new Error(`${e?.code ?? "sin código"} (${e?.status ?? "?"}): ${e?.message ?? ""}`));
  return FALLO;
}

function fallo(donde: string, e: unknown): Estado {
  if (e instanceof SinAcceso) return { error: "El acceso todavía no está configurado en este sitio." };
  registrarError(donde, e);
  return { error: "No pudimos conectar. Revisa tu internet e intenta de nuevo." };
}

const texto = (fd: FormData, campo: string) => String(fd.get(campo) ?? "");

/**
 * Límite por persona y por correo para entrar, registrarse, recuperar y reenviar (ver la migración limites_acceso).
 * Si el límite no se puede consultar, no se bloquea a nadie: Supabase tiene además los suyos.
 */
async function limiteAcceso(correo: string): Promise<Estado> {
  if (!process.env.SUPABASE_SECRET_KEY) return undefined; // solo en desarrollo sin la clave secreta
  try {
    const { data, error } = await clienteAdmin().rpc("consumir_limite_acceso", { p_huella: huellaDe(await headers()), p_correo: huellaCorreo(correo) });
    if (error) throw new Error(`consumir_limite_acceso: ${error.code ?? "sin código"}`);
    if (data === false) return { error: "Hubo muchos intentos. Espera unos minutos y prueba de nuevo." };
  } catch (e) {
    registrarError("limite-acceso", e);
  }
  return undefined;
}

const recordar = (fd: FormData, e: Estado): Estado => e && { ...e, valores: { correo: texto(fd, "correo").slice(0, 254), nombre: texto(fd, "nombre").slice(0, 60) } };

// ---------- Registro, entrada y recuperación ----------

async function registrarseSinRecordar(fd: FormData): Promise<Estado> {
  const r = esquemaRegistroCuenta.safeParse({
    nombre: texto(fd, "nombre"), correo: texto(fd, "correo"), contrasena: texto(fd, "contrasena"), acepta: fd.get("acepta") ?? undefined,
  });
  if (!r.success) {
    const campo = String(r.error.issues[0]?.path[0] ?? "");
    const error = { correo: "Escribe un correo completo, como nombre@correo.com.", contrasena: CONTRASENA_CORTA, acepta: "Marca la casilla para crear tu cuenta.", nombre: "El nombre puede tener hasta 60 caracteres." }[campo] ?? FALLO;
    return { error, campo };
  }
  const { nombre, correo, contrasena } = r.data;
  const limite = await limiteAcceso(correo);
  if (limite) return limite;
  let conSesion = false;
  try {
    const supabase = await clienteSupabase();
    const { data, error } = await supabase.auth.signUp({
      email: correo,
      password: contrasena,
      options: {
        emailRedirectTo: `${await origenPeticion()}/auth/confirmar`,
        // La base guarda el consentimiento con estos datos al crear el usuario (ver la migración de la fase 2).
        data: { nombre: nombre || null, mayor_de_edad: true, version_privacidad: sitio.privacidad.version },
      },
    });
    if (error) return { error: traducir("registro", error), campo: error.code === "weak_password" ? "contrasena" : undefined };
    conSesion = Boolean(data.session);
  } catch (e) {
    return fallo("registro", e);
  }
  // Si el correo ya tenía cuenta, Supabase responde igual (no revela quién está registrado).
  if (conSesion) redirect("/panel");
  return { aviso: "confirmar", correo };
}

async function entrarSinRecordar(fd: FormData): Promise<Estado> {
  const r = esquemaEntrar.safeParse({ correo: texto(fd, "correo"), contrasena: texto(fd, "contrasena") });
  if (!r.success) return { error: "Escribe tu correo y tu contraseña.", campo: r.error.issues[0]?.path[0] === "correo" ? "correo" : "contrasena" };
  const limite = await limiteAcceso(r.data.correo);
  if (limite) return limite;
  try {
    const supabase = await clienteSupabase();
    const { error } = await supabase.auth.signInWithPassword({ email: r.data.correo, password: r.data.contrasena });
    if (error?.code === "email_not_confirmed") return { aviso: "sin_confirmar", correo: r.data.correo };
    if (error) return { error: traducir("entrar", error) };
  } catch (e) {
    return fallo("entrar", e);
  }
  redirect(siguienteSeguro(fd.get("siguiente")));
}

export async function reenviarConfirmacion(_: Estado, fd: FormData): Promise<Estado> {
  const r = esquemaCorreo.safeParse({ correo: texto(fd, "correo") });
  if (!r.success) return { error: "Falta el correo." };
  const limite = await limiteAcceso(r.data.correo);
  if (limite) return limite;
  try {
    const supabase = await clienteSupabase();
    const { error } = await supabase.auth.resend({
      type: "signup", email: r.data.correo, options: { emailRedirectTo: `${await origenPeticion()}/auth/confirmar` },
    });
    if (error) return { error: traducir("reenviar", error) };
  } catch (e) {
    return fallo("reenviar", e);
  }
  return { aviso: "reenviado", correo: r.data.correo };
}

async function recuperarSinRecordar(fd: FormData): Promise<Estado> {
  const r = esquemaCorreo.safeParse({ correo: texto(fd, "correo") });
  if (!r.success) return { error: "Escribe un correo completo, como nombre@correo.com.", campo: "correo" };
  const limite = await limiteAcceso(r.data.correo);
  if (limite) return limite;
  try {
    const supabase = await clienteSupabase();
    const { error } = await supabase.auth.resetPasswordForEmail(r.data.correo, { redirectTo: `${await origenPeticion()}/auth/confirmar` });
    // Solo se avisa del límite: cualquier otra respuesta es igual, exista o no la cuenta.
    if (error && (error.status === 429 || error.code?.startsWith("over_"))) return { error: traducir("recuperar", error) };
    if (error) traducir("recuperar", error);
  } catch (e) {
    return fallo("recuperar", e);
  }
  return { aviso: "enviado", correo: r.data.correo };
}

const CORREO_CAMBIADO = "/cuenta?correo=cambiado";

/** Enlace de los correos. Se confirma con un botón y no al abrir la página: así los antivirus del correo no gastan el enlace. */
export async function confirmarEnlace(_: Estado, fd: FormData): Promise<Estado> {
  const codigo = texto(fd, "code");
  const enlace = esquemaEnlace.safeParse({ token_hash: texto(fd, "token_hash"), type: texto(fd, "type") });
  let destino = "/panel";
  try {
    const supabase = await clienteSupabase();
    if (enlace.success) {
      const { data, error } = await supabase.auth.verifyOtp({ token_hash: enlace.data.token_hash, type: enlace.data.type });
      if (error) return { error: traducir("confirmar", error) };
      if (enlace.data.type === "recovery") destino = "/nueva-contrasena";
      if (enlace.data.type === "email_change") {
        // Con "Secure email change" hay un enlace en cada correo: el primero que se abre no termina el cambio.
        if (!data.session) return { aviso: "falta_otro_correo" };
        destino = CORREO_CAMBIADO;
      }
    } else if (/^[A-Za-z0-9_-]{8,200}$/.test(codigo)) {
      // Plantillas de correo sin personalizar: Supabase ya verificó y manda un código de un solo uso.
      const { error } = await supabase.auth.exchangeCodeForSession(codigo);
      if (error) return { error: "Abre el enlace en el mismo navegador donde lo pediste, o pide uno nuevo." };
      if (texto(fd, "type") === "email_change") destino = CORREO_CAMBIADO;
    } else {
      return { error: "Este enlace está incompleto. Ábrelo de nuevo desde el correo." };
    }
  } catch (e) {
    return fallo("confirmar", e);
  }
  redirect(destino);
}

export async function guardarNuevaContrasena(_: Estado, fd: FormData): Promise<Estado> {
  const r = esquemaNuevaContrasena.safeParse({ contrasena: texto(fd, "contrasena") });
  if (!r.success) return { error: CONTRASENA_CORTA, campo: "contrasena" };
  try {
    const supabase = await clienteSupabase();
    const { error } = await supabase.auth.updateUser({ password: r.data.contrasena });
    if (error) return { error: traducir("nueva-contrasena", error), campo: "contrasena" };
  } catch (e) {
    return fallo("nueva-contrasena", e);
  }
  redirect("/panel");
}

// ---------- Cuenta ----------

async function aceptarPrivacidadSinRecordar(fd: FormData): Promise<Estado> {
  if (fd.get("acepta") !== "si") return { error: "Marca la casilla para continuar.", campo: "acepta" };
  const nombre = esquemaNombre.safeParse({ nombre: texto(fd, "nombre") });
  try {
    const supabase = await clienteSupabase();
    const { error } = await supabase.rpc("aceptar_privacidad", { p_version: sitio.privacidad.version });
    if (error) return fallo("bienvenida", new Error(`aceptar_privacidad: ${error.code}`));
    if (fd.has("nombre") && nombre.success && nombre.data.nombre) await supabase.rpc("actualizar_nombre", { p_nombre: nombre.data.nombre });
  } catch (e) {
    return fallo("bienvenida", e);
  }
  redirect(siguienteSeguro(fd.get("siguiente")));
}

async function cambiarNombreSinRecordar(fd: FormData): Promise<Estado> {
  const r = esquemaNombre.safeParse({ nombre: texto(fd, "nombre") });
  if (!r.success) return { error: "El nombre puede tener hasta 60 caracteres.", campo: "nombre" };
  try {
    const supabase = await clienteSupabase();
    const { error } = await supabase.rpc("actualizar_nombre", { p_nombre: r.data.nombre });
    if (error) return fallo("nombre", new Error(`actualizar_nombre: ${error.code}`));
  } catch (e) {
    return fallo("nombre", e);
  }
  revalidatePath("/", "layout");
  return { aviso: "Nombre guardado." };
}

export async function cambiarContrasena(_: Estado, fd: FormData): Promise<Estado> {
  const r = esquemaNuevaContrasena.safeParse({ contrasena: texto(fd, "contrasena") });
  if (!r.success) return { error: CONTRASENA_CORTA, campo: "contrasena" };
  try {
    const supabase = await clienteSupabase();
    const { data } = await supabase.auth.getUser();
    const usuario = data.user;
    if (!usuario?.email) return { error: "Tu sesión terminó. Vuelve a entrar." };
    const limite = await limiteCuenta(supabase, "contrasena");
    if (limite) return limite;
    // Si ya tiene contraseña, se pide la actual: alguien con el celular desbloqueado no debería poder cambiarla.
    if (tieneContrasena(usuario) && !(await contrasenaCorrecta(supabase, usuario.email, texto(fd, "actual")))) {
      return { error: "La contraseña actual no es correcta.", campo: "actual" };
    }
    const { error } = await supabase.auth.updateUser({ password: r.data.contrasena });
    if (error) return { error: traducir("cambiar-contrasena", error), campo: "contrasena" };
  } catch (e) {
    return fallo("cambiar-contrasena", e);
  }
  revalidatePath("/cuenta");
  return { aviso: "Contraseña cambiada." };
}

/**
 * Pide el cambio de correo. Supabase envía un enlace al correo nuevo (y, con "Secure email change", otro al
 * actual); el cambio se hace al confirmar. Hasta entonces la persona sigue entrando con su correo de siempre.
 */
async function cambiarCorreoSinRecordar(fd: FormData): Promise<Estado> {
  const r = esquemaCorreo.safeParse({ correo: texto(fd, "correo") });
  if (!r.success) return { error: "Escribe un correo completo, como nombre@correo.com.", campo: "correo" };
  const correo = r.data.correo;
  try {
    const supabase = await clienteSupabase();
    const { data } = await supabase.auth.getUser();
    const usuario = data.user;
    if (!usuario?.email) return { error: "Tu sesión terminó. Vuelve a entrar." };
    if (correo === usuario.email.toLowerCase()) return { error: "Ese ya es el correo de tu cuenta.", campo: "correo" };
    // Antes de revisar la contraseña: así el límite también frena a quien intenta adivinarla.
    const limite = await limiteCuenta(supabase, "correo");
    if (limite) return limite;
    // Quien cambia el correo se queda con la cuenta: se pide la contraseña, como para cambiarla.
    if (tieneContrasena(usuario) && !(await contrasenaCorrecta(supabase, usuario.email, texto(fd, "actual")))) {
      return { error: "La contraseña no es correcta.", campo: "actual" };
    }
    const { error } = await supabase.auth.updateUser(
      { email: correo },
      { emailRedirectTo: `${await origenPeticion()}/auth/confirmar?type=email_change` },
    );
    if (error) return { error: traducir("cambiar-correo", error), campo: error.code === "email_exists" || error.code === "email_address_invalid" ? "correo" : undefined };
  } catch (e) {
    return fallo("cambiar-correo", e);
  }
  revalidatePath("/cuenta");
  return { aviso: "correo_enviado", correo };
}

type Cliente = Awaited<ReturnType<typeof clienteSupabase>>;
type UsuarioAuth = { identities?: { provider: string }[] | null };

const tieneContrasena = (u: UsuarioAuth) => Boolean(u.identities?.some((i) => i.provider === "email"));

async function contrasenaCorrecta(supabase: Cliente, correo: string, contrasena: string): Promise<boolean> {
  if (!contrasena || contrasena.length > LARGO_CONTRASENA.max) return false;
  const { error } = await supabase.auth.signInWithPassword({ email: correo, password: contrasena });
  return !error;
}

/** Límite por persona de "Mi cuenta" (ver la migración cambiar_correo). Devuelve el error a mostrar, o nada. */
async function limiteCuenta(supabase: Cliente, accion: "correo" | "contrasena"): Promise<Estado> {
  const { data, error } = await supabase.rpc("consumir_limite_cuenta", { p_accion: accion });
  if (error) throw new Error(`consumir_limite_cuenta: ${error.code ?? "sin código"}`);
  if (data === false) {
    return { error: accion === "correo"
      ? "Ya pediste varios cambios de correo. Espera una hora y prueba de nuevo."
      : "Hubo muchos intentos. Espera 15 minutos y prueba de nuevo." };
  }
  return undefined;
}

export async function cerrarSesion(fd: FormData): Promise<void> {
  try {
    const supabase = await clienteSupabase();
    await supabase.auth.signOut({ scope: fd.get("alcance") === "todos" ? "global" : "local" });
  } catch (e) {
    registrarError("salir", e);
  }
  redirect("/");
}

export async function eliminarCuenta(_: Estado, fd: FormData): Promise<Estado> {
  if (texto(fd, "confirmacion").trim().toUpperCase() !== "ELIMINAR") return { error: "Escribe ELIMINAR para confirmar.", campo: "confirmacion" };
  try {
    const supabase = await clienteSupabase();
    // getUser consulta a Supabase: confirma que la sesión sigue viva antes de borrar nada.
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return { error: "Tu sesión terminó. Vuelve a entrar." };
    const borrado = await clienteAdmin().auth.admin.deleteUser(data.user.id);
    if (borrado.error) return fallo("eliminar", new Error(`deleteUser: ${borrado.error.code ?? borrado.error.status}`));
    await supabase.auth.signOut({ scope: "local" });
  } catch (e) {
    return fallo("eliminar", e);
  }
  redirect("/cuenta-eliminada");
}

// Lo que usan los formularios: las mismas acciones, recordando lo escrito.
export async function registrarse(_: Estado, fd: FormData) { return recordar(fd, await registrarseSinRecordar(fd)); }
export async function entrar(_: Estado, fd: FormData) { return recordar(fd, await entrarSinRecordar(fd)); }
export async function recuperar(_: Estado, fd: FormData) { return recordar(fd, await recuperarSinRecordar(fd)); }
export async function aceptarPrivacidad(_: Estado, fd: FormData) { return recordar(fd, await aceptarPrivacidadSinRecordar(fd)); }
export async function cambiarNombre(_: Estado, fd: FormData) { return recordar(fd, await cambiarNombreSinRecordar(fd)); }
export async function cambiarCorreo(_: Estado, fd: FormData) { return recordar(fd, await cambiarCorreoSinRecordar(fd)); }
