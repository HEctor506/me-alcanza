"use client";
import { useRef, useState } from "react";
import { leerMonto } from "@/lib/dinero";
import {
  CATEGORIAS, compromisosDelMes, cuotasPagadas, deudaEnMes, estadoPago, fechaEnMes, hace, MESES, mesDe, pagosDe, textoDiaMes, vigente,
  type Cobro, type Deuda, type Fijo,
} from "@/lib/panel";
import { aTexto, deshacerBorrado, usePanel } from "./contexto";

type Tab = "fijo" | "deuda" | "cxc";
const TABS: [Tab, string][] = [["fijo", "Gastos fijos"], ["deuda", "Mis deudas"], ["cxc", "Me deben"]];

function Formulario({ tab }: { tab: Tab }) {
  const { hoy, enviar, toast } = usePanel();
  const [cuotas, setCuotas] = useState(true);
  const [error, setError] = useState("");
  const nombre = useRef<HTMLInputElement>(null);
  const monto = useRef<HTMLInputElement>(null);
  const total = useRef<HTMLInputElement>(null);
  const ver = (t: Tab[], soloCuotas = false) => !t.includes(tab) || (soloCuotas && !cuotas);
  return (
    <form className="addf" id="addForm" autoComplete="off" onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const f = new FormData(form);
      const n = String(f.get("nombre")).trim();
      const m = leerMonto(String(f.get("monto")));
      if (!n) { nombre.current?.focus(); return; }
      if (!m) { monto.current?.focus(); return; }
      if (tab === "deuda" && cuotas && !(parseInt(String(f.get("cuotas")), 10) > 0)) { total.current?.focus(); return; }
      const r = tab === "fijo" ? await enviar("fijo", { nombre: n, monto: aTexto(m), dia: String(f.get("dia")), categoria: String(f.get("categoria")) })
        : tab === "deuda" ? await enviar("deuda", { nombre: n, tipo: cuotas ? "cuotas" : "fija", cuota: aTexto(m), dia: String(f.get("dia")), cuotas: cuotas ? String(f.get("cuotas")) : "", pagadas_antes: cuotas ? String(f.get("previas")) : "" })
          : await enviar("cobro", { persona: n, monto: aTexto(m), fecha: String(f.get("desde")) || hoy, nota: String(f.get("nota")).trim() });
      setError(r?.error ?? "");
      if (!r || r.error) return;
      form.reset();
      setCuotas(true);
      toast(`Agregado: ${n}`);
      nombre.current?.focus();
    }}>
      <label className="w"><span id="lNom">{{ fijo: "Gasto fijo", deuda: "Deuda", cxc: "¿Quién te debe?" }[tab]}</span>
        <input id="cNom" name="nombre" ref={nombre} maxLength={60} placeholder={{ fijo: "Ej. alquiler, luz, internet", deuda: "Ej. préstamo, tarjeta, carro", cxc: "Ej. Carlos" }[tab]} />
      </label>
      <label hidden={ver(["deuda"])}>Tipo
        <select id="cTipo" name="tipo" value={cuotas ? "cuotas" : "fija"} onChange={(e) => setCuotas(e.target.value === "cuotas")}>
          <option value="cuotas">En cuotas</option><option value="fija">Fija mensual (sin fin)</option>
        </select>
      </label>
      <label><span id="lMonto">{{ fijo: "Monto mensual", deuda: cuotas ? "Cuota mensual" : "Pago mensual", cxc: "Monto" }[tab]}</span>
        <input id="cMonto" name="monto" ref={monto} inputMode="decimal" placeholder="0" maxLength={14} />
      </label>
      <label hidden={ver(["fijo", "deuda"])}>Día de pago<input id="cDia" name="dia" type="number" min={1} max={31} inputMode="numeric" placeholder="1 a 31" /></label>
      <label hidden={ver(["fijo"])}>Categoría<select id="cCat" name="categoria">{CATEGORIAS.gasto.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label hidden={ver(["deuda"], true)}>Total de cuotas<input id="cCuotas" name="cuotas" ref={total} type="number" min={1} max={600} inputMode="numeric" placeholder="Ej. 12" /></label>
      <label hidden={ver(["deuda"], true)}>Cuotas ya pagadas<input id="cPrevias" name="previas" type="number" min={0} inputMode="numeric" placeholder="0" /></label>
      <label hidden={ver(["cxc"])}>Desde<input id="cDesde" name="desde" type="date" defaultValue={hoy} /></label>
      <label className="w" hidden={ver(["cxc"])}>Nota<input id="cNota" name="nota" maxLength={80} placeholder="Ej. le presté para el taxi" /></label>
      <button id="cAdd" type="submit">Agregar</button>
      {error && <p className="err" role="alert">{error}</p>}
    </form>
  );
}

export function Compromisos() {
  const { datos, hoy, ver, pro, fmt, enviar, toast, confirmar } = usePanel();
  const [tab, setTab] = useState<Tab>("fijo");
  const esAct = ver === mesDe(hoy);
  const k = compromisosDelMes(datos, ver);

  const pagar = async (tipo: "fijo" | "deuda", x: Fijo | Deuda) => {
    const r = await enviar("pagar", { tipo, id: x.id, fecha: esAct ? undefined : fechaEnMes(x.dia, ver) });
    if (!r) return;
    if (r.error) { toast(r.error); return; }
    const monto = "monto" in x ? x.monto : x.cuota;
    toast(`Pagado: ${x.nombre} por ${fmt(monto)}`, r.id ? async () => {
      const b = await enviar("borrar", { tipo: "movimiento", id: r.id });
      if (b?.error) toast(b.error);
    } : null);
  };
  const cobrado = async (c: Cobro) => {
    const r = await enviar("cobrado", { id: c.id, cobrado: "si" });
    if (!r) return;
    if (r.error) { toast(r.error); return; }
    toast(`${c.persona} te pagó ${fmt(c.monto)}: sumado a ingresos`, async () => {
      const b = await enviar("cobrado", { id: c.id, cobrado: "no" });
      if (b?.error) toast(b.error);
    });
  };
  const borrar = (tipo: "fijo" | "deuda" | "cobro", id: string, nombre: string, mensaje: string) => confirmar(mensaje, async () => {
    const r = await enviar("borrar", { tipo, id });
    if (!r) return;
    if (r.error) { toast(r.error); return; }
    // En Gratis no se pueden volver a crear deudas ni cobros, así que no se ofrece deshacer.
    const puede = r.dato && (pro || tipo === "fijo");
    toast(`Eliminado: ${nombre}`, puede ? () => void deshacerBorrado(enviar, toast, tipo, r.dato!) : null);
  });
  const acciones = (id: string, oculto: boolean, etiqueta: string, alPagar: () => void, alBorrar: () => void, nombre: string) => (
    <div className="cact">
      {!oculto && <button type="button" className="pay" onClick={alPagar}>{etiqueta}<span className="sr-only"> {nombre}</span></button>}
      <button type="button" className="del" aria-label={`Eliminar ${nombre}`} onClick={alBorrar}>×</button>
    </div>
  );
  const chip = (e: { t: string; c: string }) => <p className="cact" style={{ gridRow: 2, gridColumn: 1, margin: 0 }}><span className={`chip ${e.c}`}>{e.t}</span></p>;

  let lista: React.ReactNode;
  if (tab === "fijo") {
    const l = [...datos.fijos].sort((a, b) => a.dia - b.dia);
    lista = l.length ? l.map((x) => {
      if (!vigente(x, ver)) return (
        <li key={x.id} className="citem done"><div><h4>{x.nombre}</h4><p>Empieza a contar desde {MESES[+x.desde.slice(5, 7) - 1]} de {x.desde.slice(0, 4)}</p></div><strong>{fmt(x.monto)}</strong></li>
      );
      const pagado = pagosDe(datos, "fijo_id", x.id, ver).length > 0;
      return (
        <li key={x.id} className={`citem${pagado ? " done" : ""}`}>
          <div><h4>{x.nombre}</h4><p>{x.categoria} · día {x.dia} de cada mes</p></div>
          <strong>{fmt(x.monto)}</strong>
          {acciones(x.id, pagado, esAct ? "Pagar ahora" : "Marcar pagado", () => void pagar("fijo", x),
            () => borrar("fijo", x.id, x.nombre, `Se borrará ${x.nombre} de tus gastos fijos. Los pagos que ya registraste se quedan en tus movimientos.`), x.nombre)}
          {chip(estadoPago(x.dia, pagado, ver, hoy))}
        </li>
      );
    }) : <li className="vacio">Agrega lo que pagas todos los meses: alquiler, luz, agua, internet, teléfono, suscripciones…</li>;
  } else if (tab === "deuda") {
    lista = datos.deudas.length ? datos.deudas.map((x) => {
      const n = cuotasPagadas(datos, x);
      const cu = x.tipo === "cuotas";
      const fin = cu && n >= x.cuotas;
      const pagado = pagosDe(datos, "deuda_id", x.id, ver).length > 0;
      const enMes = deudaEnMes(datos, x, ver);
      const det = cu ? `Cuota ${Math.min(n, x.cuotas)} de ${x.cuotas} pagada · ${fin ? "deuda saldada" : `te faltan ${fmt((x.cuotas - n) * x.cuota)}`}` : "Pago fijo mensual sin fecha de fin";
      return (
        <li key={x.id} className={`citem${fin || pagado ? " done" : ""}`}>
          <div><h4>{x.nombre}</h4><p>{det} · día {x.dia}</p></div>
          <strong>{fmt(x.cuota)}<br /><small style={{ font: "500 13px var(--hd)", color: "var(--mut)" }}>al mes</small></strong>
          {cu && <div className="prog"><div style={{ width: `${Math.min(100, (n / x.cuotas) * 100)}%` }} /></div>}
          {acciones(x.id, pagado || !enMes, esAct ? "Pagar cuota" : "Marcar pagada", () => void pagar("deuda", x),
            () => borrar("deuda", x.id, x.nombre, `Se borrará ${x.nombre} de tus deudas. Los pagos que ya registraste se quedan en tus movimientos.`), x.nombre)}
          {enMes && chip(estadoPago(x.dia, pagado, ver, hoy))}
        </li>
      );
    }) : <li className="vacio">Agrega tus préstamos, tarjetas o compras a plazos. Si es en cuotas, verás cuántas llevas y cuánto te falta.</li>;
  } else {
    const l = [...datos.cobros].sort((a, b) => Number(Boolean(a.cobrado_en)) - Number(Boolean(b.cobrado_en)) || (a.fecha < b.fecha ? -1 : 1));
    lista = l.length ? l.map((x) => (
      <li key={x.id} className={`citem${x.cobrado_en ? " done" : ""}`}>
        <div><h4>{x.persona}</h4><p>{x.cobrado_en ? `Te pagó el ${textoDiaMes(x.cobrado_en)}` : `Desde el ${textoDiaMes(x.fecha)} · ${hace(x.fecha, hoy)}`}{x.nota ? ` · ${x.nota}` : ""}</p></div>
        <strong style={{ color: x.cobrado_en ? "var(--teal)" : "var(--yel)" }}>{fmt(x.monto)}</strong>
        {acciones(x.id, Boolean(x.cobrado_en) || !pro, "Ya me pagó", () => void cobrado(x),
          () => borrar("cobro", x.id, x.persona, `Se borrará de la lista lo que te debe ${x.persona} (${fmt(x.monto)}). Si ya te pagó, el ingreso registrado se queda.`), x.persona)}
      </li>
    )) : <li className="vacio">Anota aquí quién te debe dinero, cuánto y desde cuándo. Cuando te paguen, tócalo y se suma como ingreso.</li>;
  }

  const soloLectura = !pro && tab !== "fijo";
  const hayDatos = tab === "deuda" ? datos.deudas.length > 0 : datos.cobros.length > 0;
  return (
    <section className="band alt" id="compromisos" aria-labelledby="cTit">
      <div className="wrap">
        <h3 id="cTit">Compromisos y cuentas de {MESES[+ver.slice(5) - 1]}</h3>
        <div className="ckpis">
          <div><span>Por pagar este mes</span><b id="kPend">{fmt(k.pendiente)}</b></div>
          <div><span>Ya pagado de fijos y deudas</span><b id="kPag" style={{ color: "var(--teal)" }}>{fmt(k.pagado)}</b></div>
          <div><span>Te deben</span><b id="kDeben" style={{ color: "var(--yel)" }}>{fmt(k.teDeben)}</b></div>
        </div>
        <div className="tabs" role="tablist" aria-label="Compromisos">
          {TABS.map(([t, texto]) => (
            <button key={t} id={`tab-${t}`} type="button" role="tab" aria-selected={tab === t} aria-controls="panel-compromisos" onClick={() => setTab(t)}>{texto}</button>
          ))}
        </div>
        <div id="panel-compromisos" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {soloLectura ? (
            <p className="soloLectura">
              {hayDatos
                ? tab === "deuda" ? "En el plan Gratis tus deudas quedan a la vista y siguen contando en «¿Me alcanza?». Puedes pagar cuotas o borrarlas; para agregar necesitas Pro."
                  : "En el plan Gratis lo que te deben queda a la vista. Puedes borrarlo; para agregar o marcar que ya te pagaron necesitas Pro."
                : tab === "deuda" ? "Lleva tus préstamos, tarjetas o compras a plazos: cuántas cuotas llevas y cuánto te falta. Es del plan Pro."
                  : "Anota quién te debe dinero, cuánto y desde cuándo. Es del plan Pro."}
            </p>
          ) : <Formulario key={tab} tab={tab} />}
          <ul id="clist">{lista}</ul>
        </div>
      </div>
    </section>
  );
}
