import type { Metadata } from "next";
import Link from "next/link";
import { FaltaOtroCorreo, FormConfirmar } from "@/componentes/acceso/Formularios";
import { leerParametro, Tarjeta, type Parametros } from "@/componentes/acceso/Tarjeta";

export const metadata: Metadata = { title: "Confirmar", referrer: "no-referrer" };

const TEXTOS: Record<string, { titulo: string; bajada: string; boton: string }> = {
  recovery: { titulo: "Crea una contraseña nueva", bajada: "Toca el botón para continuar.", boton: "Continuar" },
  email_change: { titulo: "Confirma el cambio de correo", bajada: "Toca el botón para continuar.", boton: "Confirmar el cambio" },
  email: { titulo: "Confirma tu correo", bajada: "Toca el botón para activar tu cuenta.", boton: "Confirmar mi correo" },
};

/** Destino de los enlaces de los correos de Supabase. Ver supabase/plantillas/. */
export default async function Confirmar({ searchParams }: { searchParams: Parametros }) {
  const p = await searchParams;
  const tipo = leerParametro(p.type) ?? "email";
  const datos = Object.fromEntries(
    (["token_hash", "type", "code"] as const).flatMap((k) => { const v = leerParametro(p[k]); return v ? [[k, v]] : []; }),
  );
  const t = TEXTOS[tipo] ?? TEXTOS.email!;

  // Cambio de correo con las plantillas de fábrica: el primer enlace que se abre vuelve con un mensaje y sin código.
  if (tipo === "email_change" && leerParametro(p.message) && !datos.token_hash && !datos.code && !leerParametro(p.error_code)) {
    return (
      <Tarjeta titulo="Confirma el cambio de correo">
        <FaltaOtroCorreo />
      </Tarjeta>
    );
  }
  // Supabase devuelve aquí los errores del enlace (por ejemplo, si ya se usó).
  if (leerParametro(p.error_code) || (!datos.token_hash && !datos.code)) {
    return (
      <Tarjeta titulo="Este enlace ya no sirve">
        <p>Puede que haya vencido o que ya lo hayas usado. Si ya confirmaste tu correo, solo entra.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/entrar" className="boton">Ir a entrar</Link>
          <Link href="/recuperar" className="inline-flex min-h-13 items-center px-2 font-semibold underline underline-offset-4">Pedir otro enlace</Link>
        </div>
      </Tarjeta>
    );
  }
  return (
    <Tarjeta titulo={t.titulo} bajada={t.bajada}>
      <FormConfirmar datos={datos} boton={t.boton} />
    </Tarjeta>
  );
}
