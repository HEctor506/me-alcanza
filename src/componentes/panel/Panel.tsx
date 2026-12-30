"use client";
import { useState } from "react";
import { BarraDelMes } from "@/componentes/BarraDelMes";
import { diasRestantes } from "@/lib/calculo/fechas";
import { desglosar, meAlcanza } from "@/lib/calculo/me-alcanza";
import { dinero, leerMonto } from "@/lib/dinero";
import { armarMes, CATEGORIAS, type Datos, type Movimiento } from "@/lib/panel";
import { Formulario } from "./Envio";

const caja = "rounded-3xl bg-noche-2 p-5 sm:p-6";
const menor = "inline-flex min-h-11 items-center rounded-xl bg-noche-3 px-3 text-sm font-semibold hover:bg-linea";
const paraCampo = (c: number) => (c ? (c / 100).toFixed(2) : "");
const nombreMes = (m: string) => new Intl.DateTimeFormat("es-EC", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T12:00:00Z`));
const moverMes = (m: string, n: number) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + n, 1)).toISOString().slice(0, 7);

function Campo({ etiqueta, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { etiqueta: string }) {
  return <label className="flex min-w-0 flex-1 basis-36 flex-col gap-1 text-sm text-suave">{etiqueta}<input className="campo" autoComplete="off" {...p} /></label>;
}
const Monto = (p: React.ComponentProps<typeof Campo>) => <Campo inputMode="decimal" maxLength={14} placeholder="0" {...p} />;

function FormMovimiento({ hoy, editando, terminar }: { hoy: string; editando: Movimiento | null; terminar: () => void }) {
  const [tipo, setTipo] = useState<"gasto" | "ingreso">(editando?.tipo ?? "gasto");
  const categorias: string[] = [...CATEGORIAS[tipo]];
  return (
    <section aria-labelledby="t-anotar" className={caja}>
      <h2 id="t-anotar" className="text-2xl">{editando ? "Editar movimiento" : "Anotar"}</h2>
      <Formulario op="movimiento" className="mt-4 flex flex-wrap gap-3" alGuardar={terminar}>
        {editando && <input type="hidden" name="id" value={editando.id} />}
        <label className="flex basis-36 flex-1 flex-col gap-1 text-sm text-suave">Tipo
          <select name="tipo" className="campo" value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
            <option value="gasto">Gasto</option><option value="ingreso">Ingreso</option>
          </select>
        </label>
        <Monto etiqueta="Monto" name="monto" required defaultValue={editando ? paraCampo(editando.monto) : ""} />
        <label className="flex basis-36 flex-1 flex-col gap-1 text-sm text-suave">Categoría
          <select name="categoria" className="campo" defaultValue={editando?.categoria}>{categorias.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <Campo etiqueta="Fecha" name="fecha" type="date" required defaultValue={editando?.fecha ?? hoy} />
        <Campo etiqueta="Nota (opcional)" name="nota" maxLength={80} defaultValue={editando?.nota} />
        <div className="flex basis-full gap-3">
          <button className="boton flex-1">{editando ? "Guardar cambios" : "Registrar"}</button>
          {editando && <button type="button" className={menor} onClick={terminar}>Cancelar</button>}
        </div>
      </Formulario>
    </section>
  );
}

export function Panel({ datos, hoy, pro }: { datos: Datos; hoy: string; pro: boolean }) {
  const [precio, setPrecio] = useState("");
  const [ver, setVer] = useState(hoy.slice(0, 7));
  const [editando, setEditando] = useState<Movimiento | null>(null);

  const mes = armarMes(datos, hoy);
  const d = desglosar(mes);
  const centavos = leerMonto(precio);
  const r = centavos ? meAlcanza(centavos, mes, diasRestantes(hoy)) : null;

  const delMes = datos.movimientos.filter((m) => m.fecha.startsWith(ver));
  const total = (t: string) => delMes.filter((m) => m.tipo === t).reduce((a, m) => a + m.monto, 0);
  const porCategoria = Object.entries(delMes.filter((m) => m.tipo === "gasto").reduce<Record<string, number>>((a, m) => ({ ...a, [m.categoria]: (a[m.categoria] ?? 0) + m.monto }), {})).sort((a, b) => b[1] - a[1]);
  const porDia = delMes.filter((m) => m.tipo === "gasto").reduce<Record<number, number>>((a, m) => ({ ...a, [+m.fecha.slice(8)]: (a[+m.fecha.slice(8)] ?? 0) + m.monto }), {});
  const primero = new Date(`${ver}-01T12:00:00Z`);
  const huecos = (primero.getUTCDay() + 6) % 7;
  const dias = new Date(Date.UTC(primero.getUTCFullYear(), primero.getUTCMonth() + 1, 0)).getUTCDate();

  return (
    <div className="mt-8 grid items-start gap-5 lg:grid-cols-2">
      <section aria-labelledby="t-alcanza" className={caja}>
        <h2 id="t-alcanza" className="text-2xl">¿Me alcanza?</h2>
        <p className="mt-3 text-suave">Dinero libre este mes</p>
        <p className={`cifra text-5xl ${d.libre < 0 ? "text-coral" : "text-turquesa"}`} data-testid="libre">{dinero(d.libre)}</p>
        {mes.pendientes.vencidos > 0 && <p className="mt-1 font-semibold text-coral">Incluye {dinero(mes.pendientes.vencidos)} de pagos atrasados.</p>}
        <div className="mt-4 flex"><Monto etiqueta="¿Cuánto cuesta lo que quieres?" value={precio} onChange={(e) => setPrecio(e.target.value)} /></div>
        <div role="status" className="mt-3 min-h-16">
          {precio && !centavos && <p>Escribe un precio válido.</p>}
          {r?.estado === "sin_datos" && <p>Primero pon cuánto te entra al mes en «Tu sueldo y ahorro» o registra un ingreso.</p>}
          {r?.estado === "alcanza" && <p><span className="cifra text-2xl text-turquesa">Sí te alcanza.</span> Te quedarían {dinero(r.queda)}, unos {dinero(r.porDia)} por día.</p>}
          {r?.estado === "con_ahorro" && <p><span className="cifra text-2xl text-sol">Solo tocando tu ahorro.</span> Te faltan {dinero(r.falta)} de dinero libre.</p>}
          {r?.estado === "no_alcanza" && <p><span className="cifra text-2xl text-coral">Todavía no.</span> Te faltan {dinero(r.falta)}.</p>}
        </div>
        {d.base > 0 && <BarraDelMes desglose={d} precio={centavos ?? 0} />}
      </section>

      <FormMovimiento key={editando?.id ?? "nuevo"} hoy={hoy} editando={editando} terminar={() => setEditando(null)} />

      <section aria-labelledby="t-mes" className={`${caja} lg:col-span-2`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="t-mes" className="text-2xl capitalize">{nombreMes(ver)}</h2>
          <div className="flex gap-2">
            <button type="button" className={menor} onClick={() => setVer(moverMes(ver, -1))}>Mes anterior</button>
            <button type="button" className={menor} onClick={() => setVer(moverMes(ver, 1))}>Mes siguiente</button>
          </div>
        </div>
        <p className="mt-3">Entró <strong className="text-turquesa">{dinero(total("ingreso"))}</strong> · Salió <strong className="text-coral">{dinero(total("gasto"))}</strong></p>
        <div className="mt-4 grid gap-8 lg:grid-cols-2">
          <div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs" aria-label="Gasto por día">
              {["L", "M", "M", "J", "V", "S", "D"].map((x, i) => <span key={i} className="text-suave" aria-hidden="true">{x}</span>)}
              {Array.from({ length: huecos }, (_, i) => <span key={`h${i}`} />)}
              {Array.from({ length: dias }, (_, i) => i + 1).map((n) => (
                <div key={n} className={`min-h-11 min-w-0 rounded-lg p-1 ${porDia[n] ? "bg-rojo/45" : "bg-noche-3"}`}>
                  <b className="block">{n}</b>{porDia[n] ? <span className="block truncate">{dinero(porDia[n]!)}</span> : null}
                </div>
              ))}
            </div>
            <h3 className="mt-6 text-lg">En qué se fue</h3>
            {porCategoria.length === 0 && <p className="mt-2 text-suave">Aún no hay gastos en este mes.</p>}
            {porCategoria.map(([c, v]) => (
              <div key={c} className="mt-3">
                <p className="flex justify-between gap-3 text-sm"><span>{c}</span><span>{dinero(v)}</span></p>
                <div className="h-2 rounded-full bg-noche-3"><div className="h-full rounded-full bg-azul-claro" style={{ width: `${(v / porCategoria[0]![1]) * 100}%` }} /></div>
              </div>
            ))}
          </div>
          <div>
            <h3 className="text-lg">Movimientos</h3>
            {delMes.length === 0 && <p className="mt-2 text-suave">Sin movimientos en este mes. Anota el primero arriba.</p>}
            <ul className="max-h-[32rem] overflow-y-auto" tabIndex={0} aria-label="Lista de movimientos">
              {delMes.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-2 border-b border-linea py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{m.categoria}{m.nota && ` · ${m.nota}`}</p>
                    <p className="text-sm text-suave">{m.fecha.slice(8)}/{m.fecha.slice(5, 7)}</p>
                  </div>
                  <strong className={m.tipo === "ingreso" ? "text-turquesa" : ""}>{m.tipo === "ingreso" ? "+" : "−"}{dinero(m.monto)}</strong>
                  <button type="button" className={menor} onClick={() => { setEditando(m); document.getElementById("t-anotar")?.scrollIntoView({ block: "center" }); }}>Editar</button>
                  <Formulario op="borrar" confirmar={`¿Borrar ${dinero(m.monto)} de ${m.categoria}?`}>
                    <input type="hidden" name="tipo" value="movimiento" /><input type="hidden" name="id" value={m.id} />
                    <button className={menor}>Borrar</button>
                  </Formulario>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="t-fijos" className={caja}>
        <h2 id="t-fijos" className="text-2xl">Gastos fijos</h2>
        <ul className="mt-2">
          {datos.fijos.map((f) => {
            const falta = armarMes({ ...datos, fijos: [f] }, hoy).pendientes;
            const debe = falta.delMes + falta.vencidos;
            return (
              <li key={f.id} className="flex flex-wrap items-center gap-2 border-b border-linea py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate">{f.nombre} · {dinero(f.monto)}</p>
                  <p className={`text-sm ${falta.vencidos ? "text-coral" : "text-suave"}`}>Día {f.dia} · {falta.vencidos ? `debes ${dinero(debe)} con atrasos` : debe ? "pendiente este mes" : "pagado"}</p>
                </div>
                {debe > 0 && <Formulario op="pagar"><input type="hidden" name="id" value={f.id} /><button className={menor}>Marcar pagado</button></Formulario>}
                <Formulario op="borrar" confirmar={`¿Borrar ${f.nombre}? Los pagos ya anotados se quedan.`}>
                  <input type="hidden" name="tipo" value="fijo" /><input type="hidden" name="id" value={f.id} />
                  <button className={menor}>Borrar</button>
                </Formulario>
              </li>
            );
          })}
        </ul>
        {datos.fijos.length === 0 && <p className="text-suave">Agrega arriendo, internet, luz u otros pagos de cada mes.</p>}
        <Formulario op="fijo" className="mt-4 flex flex-wrap items-end gap-3">
          <Campo etiqueta="Nombre del gasto fijo" name="nombre" required maxLength={60} />
          <Monto etiqueta="Monto mensual" name="monto" required />
          <Campo etiqueta="Día de pago" name="dia" type="number" min={1} max={31} required />
          <button className="boton">Agregar</button>
        </Formulario>
      </section>

      <section aria-labelledby="t-ahorro" className={caja}>
        <h2 id="t-ahorro" className="text-2xl">Tu sueldo y ahorro</h2>
        <Formulario op="ajustes" key={`${datos.sueldo}-${datos.meta_ahorro}`} className="mt-4 flex flex-wrap items-end gap-3">
          <Monto etiqueta="Sueldo o ingreso mensual" name="sueldo" defaultValue={paraCampo(datos.sueldo)} />
          <Monto etiqueta="Quiero ahorrar al mes" name="meta_ahorro" defaultValue={paraCampo(datos.meta_ahorro)} />
          <button className="boton">Guardar</button>
        </Formulario>
        <h3 className="mt-8 text-lg">{pro ? "Tus metas" : "Tu meta"}</h3>
        {datos.metas.map((t) => {
          const junto = datos.aportes.filter((a) => a.meta_id === t.id).reduce((a, x) => a + x.monto, 0);
          return (
            <div key={t.id} className="mt-3 border-b border-linea pb-4">
              <p>{t.nombre}: <strong>{dinero(junto)}</strong> de {dinero(t.objetivo)}</p>
              <progress className="mt-1 h-3 w-full accent-turquesa" max={t.objetivo} value={Math.min(junto, t.objetivo)} aria-label={`Avance de ${t.nombre}`} />
              <Formulario op="aportar" className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={t.id} />
                <Monto etiqueta={`Monto para ${t.nombre}`} name="monto" required />
                <button className={menor} name="sentido" value="guardar">Guardar</button>
                <button className={menor} name="sentido" value="retirar">Retirar</button>
              </Formulario>
              <Formulario op="borrar" confirmar={`¿Borrar la meta ${t.nombre}? Lo que guardaste en ella vuelve a contar como dinero libre.`}>
                <input type="hidden" name="tipo" value="meta" /><input type="hidden" name="id" value={t.id} />
                <button className="mt-2 min-h-11 text-sm underline underline-offset-4">Borrar meta</button>
              </Formulario>
            </div>
          );
        })}
        {(pro || datos.metas.length === 0) ? (
          <Formulario op="meta" className="mt-4 flex flex-wrap items-end gap-3">
            <Campo etiqueta="Nueva meta" name="nombre" required maxLength={60} placeholder="Ej. viaje" />
            <Monto etiqueta="Cuánto necesitas" name="objetivo" required />
            <button className="boton">Crear meta</button>
          </Formulario>
        ) : <p className="mt-3 text-suave">El plan Gratis incluye 1 meta.</p>}
      </section>
    </div>
  );
}
