import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AccionesUsuario } from "@/componentes/admin/Acciones";
import { sitio } from "@/config/sitio";
import { exigirCuentaLista } from "@/lib/servidor/sesion";
import { clienteSupabase } from "@/lib/servidor/supabase";

export const metadata: Metadata = { title: "Administración" };

const n = z.coerce.number();
const esquemaResumen = z.object({
  usuarios: n, en_prueba: n, pagando: n, gratis: n, admins: n, avisos_sin_usuario: n, nuevos_7_dias: n, nuevos_30_dias: n, activos_7_dias: n, lista_espera: n,
  registros_por_dia: z.array(z.object({ dia: z.string(), n })),
  eventos: z.array(z.object({ nombre: z.string(), origen: z.string(), n })),
});
const esquemaUsuarios = z.object({
  total: n,
  usuarios: z.array(z.object({
    id: z.string(), email: z.string().nullable(), nombre: z.string().nullable(), rol: z.string(), plan: z.string(),
    prueba_hasta: z.string(), creado_en: z.string(), privacidad: z.string().nullable(), pagando: z.boolean(),
  })),
});
const esquemaAuditoria = z.array(z.object({ accion: z.string(), creado_en: z.string(), admin: z.string().nullable(), usuario: z.string().nullable(), detalle: z.record(z.string(), z.unknown()) }));

const fecha = (t: string) => new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Guayaquil" }).format(new Date(t));
const ACCIONES: Record<string, string> = { extender_prueba: "Dio días de Pro", terminar_prueba: "Terminó la prueba" };

/** Usuarios, planes y métricas. Nunca muestra montos ni movimientos de nadie (la base tampoco los entrega). */
export default async function Admin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { cuenta } = await exigirCuentaLista("/admin");
  if (cuenta.rol !== "admin") notFound();
  const p = await searchParams;
  const busqueda = typeof p.q === "string" ? p.q.slice(0, 60) : "";
  const pagina = Math.max(0, Math.min(1000, Number(p.pagina) || 0));

  const supabase = await clienteSupabase();
  const [r, u, a] = await Promise.all([supabase.rpc("admin_resumen"), supabase.rpc("admin_usuarios", { p_busqueda: busqueda, p_pagina: pagina }), supabase.rpc("admin_auditoria")]);
  if (r.error || u.error || a.error) throw new Error(`admin: ${r.error?.code ?? u.error?.code ?? a.error?.code}`);
  const resumen = esquemaResumen.parse(r.data);
  const usuarios = esquemaUsuarios.parse(u.data);
  const auditoria = esquemaAuditoria.parse(a.data);
  const maxDia = Math.max(1, ...resumen.registros_por_dia.map((x) => x.n));

  const tarjetas: [string, number][] = [
    ["Usuarios", resumen.usuarios], ["En prueba de Pro", resumen.en_prueba], ["Pagando Pro", resumen.pagando], ["Gratis", resumen.gratis],
    ["Nuevos (7 días)", resumen.nuevos_7_dias], ["Activos (7 días)", resumen.activos_7_dias], ["Lista de espera", resumen.lista_espera],
    ["Avisos de pago por revisar", resumen.avisos_sin_usuario],
  ];

  return (
    <>
      <h1 className="text-4xl sm:text-5xl">Administración</h1>
      <p className="mt-2 max-w-[60ch] text-suave">Ves cuentas, planes y conteos. Los movimientos, montos, metas, deudas y cobros de cada persona no se muestran aquí.</p>

      <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tarjetas.map(([t, v]) => (
          <div key={t} className="rounded-2xl bg-noche-2 p-4"><dt className="text-sm text-suave">{t}</dt><dd className="cifra mt-1 text-3xl">{v}</dd></div>
        ))}
      </dl>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="t-registros" className="rounded-3xl bg-noche-2 p-5">
          <h2 id="t-registros" className="text-2xl">Registros por día (30 días)</h2>
          {resumen.registros_por_dia.length === 0 ? <p className="mt-3 text-suave">Sin registros todavía.</p> : (
            <ul className="mt-4 space-y-1.5">
              {resumen.registros_por_dia.map((x) => (
                <li key={x.dia} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-2 text-sm">
                  <span className="text-suave">{fecha(`${x.dia}T12:00:00Z`)}</span>
                  <span className="h-2.5 rounded-full bg-noche-3"><span className="block h-full rounded-full bg-turquesa" style={{ width: `${(x.n / maxDia) * 100}%` }} /></span>
                  <span className="cifra text-right">{x.n}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="t-eventos" className="rounded-3xl bg-noche-2 p-5">
          <h2 id="t-eventos" className="text-2xl">Landing (30 días)</h2>
          {resumen.eventos.length === 0 ? <p className="mt-3 text-suave">Sin visitas registradas.</p> : (
            <table className="mt-4 w-full text-sm">
              <thead><tr className="text-left text-suave"><th className="py-1 font-normal">Evento</th><th className="font-normal">Origen</th><th className="text-right font-normal">Veces</th></tr></thead>
              <tbody>{resumen.eventos.map((e) => <tr key={e.nombre + e.origen} className="border-t border-linea"><td className="py-1.5">{e.nombre}</td><td>{e.origen}</td><td className="cifra text-right">{e.n}</td></tr>)}</tbody>
            </table>
          )}
        </section>
      </div>

      <section aria-labelledby="t-usuarios" className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="t-usuarios" className="text-2xl">Usuarios ({usuarios.total})</h2>
          <form className="flex w-full flex-wrap gap-2 sm:w-auto" role="search">
            <label className="sr-only" htmlFor="buscar">Buscar por correo o nombre</label>
            <input id="buscar" name="q" defaultValue={busqueda} placeholder="Correo o nombre" maxLength={60} className="campo min-w-0 flex-1 sm:w-60! sm:flex-none" />
            <button className="boton">Buscar</button>
          </form>
        </div>
        <ul className="mt-4">
          {usuarios.usuarios.map((x) => (
            <li key={x.id} className="grid gap-3 border-t border-linea py-4 lg:grid-cols-[1fr_auto]">
              <div className="min-w-0">
                <p className="break-all font-semibold">{x.email}{x.nombre && <span className="font-normal text-suave"> · {x.nombre}</span>}</p>
                <p className="text-sm text-suave">
                  {x.rol === "admin" ? "Administrador" : x.pagando ? "Pro pagado" : x.plan === "pro" ? `Pro de prueba hasta el ${fecha(x.prueba_hasta)}` : "Gratis"}
                  {" · "}desde el {fecha(x.creado_en)}
                  {x.privacidad !== sitio.privacidad.version && <span className="text-sol"> · falta aceptar la privacidad vigente</span>}
                </p>
              </div>
              {x.rol !== "admin" && <AccionesUsuario id={x.id} correo={x.email ?? "este usuario"} />}
            </li>
          ))}
        </ul>
        {usuarios.usuarios.length === 0 && <p className="mt-3 text-suave">No hay usuarios con esa búsqueda.</p>}
        <nav aria-label="Páginas" className="mt-4 flex gap-3">
          {pagina > 0 && <Link className="inline-flex min-h-11 items-center underline" href={`/admin?q=${encodeURIComponent(busqueda)}&pagina=${pagina - 1}`}>Anteriores</Link>}
          {(pagina + 1) * 50 < usuarios.total && <Link className="inline-flex min-h-11 items-center underline" href={`/admin?q=${encodeURIComponent(busqueda)}&pagina=${pagina + 1}`}>Siguientes</Link>}
        </nav>
      </section>

      <section aria-labelledby="t-auditoria" className="mt-10">
        <h2 id="t-auditoria" className="text-2xl">Últimos cambios de administradores</h2>
        {auditoria.length === 0 ? <p className="mt-3 text-suave">Ninguno todavía.</p> : (
          <ul className="mt-3 text-sm">
            {auditoria.map((x, i) => (
              <li key={i} className="border-t border-linea py-2">
                <span className="text-suave">{fecha(x.creado_en)}</span> · {x.admin ?? "admin borrado"} · {ACCIONES[x.accion] ?? x.accion}
                {typeof x.detalle.dias === "number" && ` (${x.detalle.dias} días)`} a {x.usuario ?? "cuenta eliminada"}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
