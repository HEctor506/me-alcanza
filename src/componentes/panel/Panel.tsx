"use client";
import { useState } from "react";
import { BarraDelMes } from "@/componentes/BarraDelMes";
import { diasRestantes } from "@/lib/calculo/fechas";
import { desglosar, meAlcanza } from "@/lib/calculo/me-alcanza";
import { dinero, leerMonto } from "@/lib/dinero";
import { armarMes, CATEGORIAS, vencimientos, type Datos, type Movimiento } from "@/lib/panel";
import { Ahorro } from "./Ahorro";
import { Cobros } from "./Cobros";
import { Deudas, GastosFijos } from "./Compromisos";
import { Formulario } from "./Envio";
import { Borrar, caja, Campo, menor, Monto, paraCampo } from "./ui";

const nombreMes = (m: string) => new Intl.DateTimeFormat("es-EC", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T12:00:00Z`));
const nombreDia = (f: string) => new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${f}T12:00:00Z`));
const moverMes = (m: string, n: number) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + n, 1)).toISOString().slice(0, 7);

function FormMovimiento({ hoy, fecha, editando, terminar }: { hoy: string; fecha: string; editando: Movimiento | null; terminar: () => void }) {
  const [tipo, setTipo] = useState<"gasto" | "ingreso">(editando?.tipo ?? "gasto");
  const categorias: string[] = [...CATEGORIAS[tipo]];
  if (editando && !categorias.includes(editando.categoria)) categorias.push(editando.categoria); // "Deuda", "Cobro"…
  return (
    <section aria-labelledby="t-anotar" className={caja}>
      <h2 id="t-anotar" className="text-2xl">{editando ? "Editar movimiento" : "Anotar"}</h2>
      {!editando && fecha !== hoy && <p className="mt-1 text-sm text-sol">Para el {nombreDia(fecha)}.</p>}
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
        <Campo etiqueta="Fecha" name="fecha" type="date" required defaultValue={editando?.fecha ?? fecha} />
        <Campo etiqueta="Nota (opcional)" name="nota" maxLength={80} defaultValue={editando?.nota} />
        <div className="flex basis-full gap-3">
          <button className="boton flex-1">{editando ? "Guardar cambios" : "Registrar"}</button>
          {(editando || fecha !== hoy) && <button type="button" className={menor} onClick={terminar}>{editando ? "Cancelar" : "Volver a hoy"}</button>}
        </div>
      </Formulario>
    </section>
  );
}

function Calendario({ datos, ver, hoy, elegir }: { datos: Datos; ver: string; hoy: string; elegir: (fecha: string) => void }) {
  const porDia = datos.movimientos.filter((m) => m.tipo === "gasto" && m.fecha.startsWith(ver))
    .reduce<Record<number, number>>((a, m) => ({ ...a, [+m.fecha.slice(8)]: (a[+m.fecha.slice(8)] ?? 0) + m.monto }), {});
  const ingreso = new Set(datos.movimientos.filter((m) => m.tipo === "ingreso" && m.fecha.startsWith(ver)).map((m) => +m.fecha.slice(8)));
  const vence = vencimientos(datos, ver);
  const primero = new Date(`${ver}-01T12:00:00Z`);
  const huecos = (primero.getUTCDay() + 6) % 7;
  const dias = new Date(Date.UTC(primero.getUTCFullYear(), primero.getUTCMonth() + 1, 0)).getUTCDate();

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {["L", "M", "M", "J", "V", "S", "D"].map((x, i) => <span key={i} className="text-suave" aria-hidden="true">{x}</span>)}
        {Array.from({ length: huecos }, (_, i) => <span key={`h${i}`} />)}
        {Array.from({ length: dias }, (_, i) => i + 1).map((n) => {
          const f = `${ver}-${String(n).padStart(2, "0")}`;
          const partes = [porDia[n] && `gastaste ${dinero(porDia[n]!)}`, ingreso.has(n) && "hubo un ingreso", vence.has(n) && `vence ${vence.get(n)!.join(", ")}`].filter(Boolean);
          return (
            <button key={n} type="button" onClick={() => elegir(f)} aria-label={`Anotar el ${nombreDia(f)}${partes.length ? `: ${partes.join(", ")}` : ""}`}
              className={`relative min-h-11 min-w-0 rounded-lg p-1 text-left hover:outline hover:outline-1 hover:outline-linea ${porDia[n] ? "bg-rojo/45" : "bg-noche-3"} ${f === hoy ? "ring-2 ring-sol" : ""}`}>
              <b className="block">{n}</b>
              {porDia[n] ? <span className="block truncate">{dinero(porDia[n]!)}</span> : null}
              <span className="absolute right-1 top-1 flex gap-0.5" aria-hidden="true">
                {ingreso.has(n) && <i className="size-1.5 rounded-full bg-turquesa" />}
                {vence.has(n) && <i className="size-1.5 rotate-45 bg-sol" />}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-suave">
        <span className="inline-flex items-center gap-1"><i className="size-2 rounded-full bg-turquesa" aria-hidden="true" /> Ingreso</span>
        <span className="inline-flex items-center gap-1"><i className="size-2 rotate-45 bg-sol" aria-hidden="true" /> Vence un pago</span>
        <span>Toca un día para anotar en esa fecha.</span>
      </p>
    </div>
  );
}

export function Panel({ datos, hoy, pro }: { datos: Datos; hoy: string; pro: boolean }) {
  const [precio, setPrecio] = useState("");
  const [ver, setVer] = useState(hoy.slice(0, 7));
  const [editando, setEditando] = useState<Movimiento | null>(null);
  const [fecha, setFecha] = useState(hoy);

  const mes = armarMes(datos, hoy);
  const d = desglosar(mes);
  const centavos = leerMonto(precio);
  const r = centavos ? meAlcanza(centavos, mes, diasRestantes(hoy)) : null;

  const delMes = datos.movimientos.filter((m) => m.fecha.startsWith(ver));
  const total = (t: string) => delMes.filter((m) => m.tipo === t).reduce((a, m) => a + m.monto, 0);
  const porCategoria = Object.entries(delMes.filter((m) => m.tipo === "gasto").reduce<Record<string, number>>((a, m) => ({ ...a, [m.categoria]: (a[m.categoria] ?? 0) + m.monto }), {})).sort((a, b) => b[1] - a[1]);
  const irAlFormulario = () => document.getElementById("t-anotar")?.scrollIntoView({ block: "center" });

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

      <FormMovimiento key={`${editando?.id ?? "nuevo"}-${fecha}`} hoy={hoy} fecha={fecha} editando={editando}
        terminar={() => { setEditando(null); setFecha(hoy); }} />

      <section aria-labelledby="t-mes" className={`${caja} lg:col-span-2`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="t-mes" className="text-2xl capitalize">{nombreMes(ver)}</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={menor} onClick={() => setVer(moverMes(ver, -1))}>Mes anterior</button>
            <button type="button" className={menor} onClick={() => setVer(moverMes(ver, 1))}>Mes siguiente</button>
            {pro ? <a href="/panel/exportar" className={menor} download>Descargar Excel</a>
              : <span className="inline-flex min-h-11 items-center text-sm text-suave">Exportar a Excel es de Pro</span>}
          </div>
        </div>
        <p className="mt-3">Entró <strong className="text-turquesa">{dinero(total("ingreso"))}</strong> · Salió <strong className="text-coral">{dinero(total("gasto"))}</strong></p>
        <div className="mt-4 grid gap-8 lg:grid-cols-2">
          <div>
            <Calendario datos={datos} ver={ver} hoy={hoy} elegir={(f) => { setEditando(null); setFecha(f); irAlFormulario(); }} />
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
                  <button type="button" className={menor} onClick={() => { setEditando(m); irAlFormulario(); }}>Editar</button>
                  <Borrar tipo="movimiento" id={m.id} pregunta={`¿Borrar ${dinero(m.monto)} de ${m.categoria}?`} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <GastosFijos datos={datos} hoy={hoy} />
      <Ahorro datos={datos} pro={pro} />
      <Deudas datos={datos} hoy={hoy} pro={pro} />
      <Cobros datos={datos} hoy={hoy} pro={pro} />
    </div>
  );
}
