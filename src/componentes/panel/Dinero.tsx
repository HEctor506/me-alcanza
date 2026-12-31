"use client";
import { useRef, useState } from "react";
import { leerMonto } from "@/lib/dinero";
import {
  alcanza, CATEGORIAS, corto, delMes, diasDelMes, MESES, mesDe, moverMes, ordenar, porCategoria, porDia, RAPIDOS, resumenMes, simbolo,
  SIN_CATEGORIA, textoDia, textoDiaAnio, textoDiaMes, vencimientos, MONEDAS, paraCampo, type Movimiento,
} from "@/lib/panel";
import { Compromisos } from "./Compromisos";
import { aTexto, deshacerBorrado, horaLocal, usePanel } from "./contexto";

type Sel = { sel: string | null; setSel: (f: string | null) => void };

function Entrada({ sel, setSel, monto: amount }: Sel & { monto: React.RefObject<HTMLInputElement | null> }) {
  const { datos, hoy, enviar, toast, fmt, setVer } = usePanel();
  const [tipo, setTipo] = useState<"gasto" | "ingreso">("gasto");
  const [cat, setCat] = useState<string | null>(null);
  const [valor, setValor] = useState("");
  const [nota, setNota] = useState("");
  const [hora, setHora] = useState("12:00");
  const [error, setError] = useState("");
  const otro = Boolean(sel && sel !== hoy);
  const centavos = leerMonto(valor) ?? 0;
  const paraHora = useRef<HTMLInputElement>(null);

  // Al elegir otro día, la hora empieza en la de ahora (como en la referencia).
  const [selAnterior, setSelAnterior] = useState(sel);
  if (sel !== selAnterior) { setSelAnterior(sel); if (sel && sel !== hoy) setHora(horaLocal()); }

  return (
    <form className="card" id="form" autoComplete="off" aria-label="Registrar un pago o ingreso" onSubmit={async (e) => {
      e.preventDefault();
      if (!(centavos > 0)) return;
      const ahora = horaLocal();
      const r = await enviar("movimiento", {
        tipo, monto: aTexto(centavos), categoria: cat ?? SIN_CATEGORIA[tipo], nota: nota.trim(), fecha: otro ? sel : undefined, hora: otro ? hora : undefined,
      });
      setError(r?.error ?? "");
      if (!r || r.error) return;
      setValor(""); setNota(""); setCat(null);
      if (!otro) { setVer(mesDe(hoy)); setSel(null); }
      toast(`${tipo === "gasto" ? "Pago" : "Ingreso"} de ${fmt(centavos)} registrado ${otro ? `el ${textoDiaMes(sel!)} ` : ""}a las ${otro ? hora : ahora}`);
      amount.current?.focus();
    }}>
      <div className="tipo" role="group" aria-label="Tipo de movimiento">
        {(["gasto", "ingreso"] as const).map((t) => (
          <button key={t} type="button" data-t={t} aria-pressed={tipo === t} onClick={() => { setTipo(t); setCat(null); amount.current?.focus(); }}>
            {t === "gasto" ? "Pago / gasto" : "Ingreso"}
          </button>
        ))}
      </div>
      <label className="monto" htmlFor="amount"><span id="sim">{simbolo(datos.moneda)}</span>
        <input id="amount" ref={amount} inputMode="decimal" placeholder="0" aria-label="Monto" maxLength={14} value={valor} onChange={(e) => setValor(e.target.value)} />
      </label>
      <div className="para" id="para" hidden={!otro}>
        <span>Registrando para el <b id="paraDia">{sel && otro ? textoDiaAnio(sel) : ""}</b></span>
        <label>a las <input type="time" id="paraHora" ref={paraHora} aria-label="Hora del registro" value={hora} onChange={(e) => setHora(e.target.value)} /></label>
        <button type="button" id="paraHoy" onClick={() => { setVer(mesDe(hoy)); setSel(null); amount.current?.focus(); }}>Volver a hoy</button>
      </div>
      <p className="hint" id="hint">Pulsa Enter para registrar. La categoría es opcional. Toca un día del calendario para registrar en otra fecha.</p>
      <div className="rapidos" id="rapidos">
        {RAPIDOS.map((r) => (
          <button key={r} type="button" onClick={() => setValor((((leerMonto(valor) ?? 0) + r * 100) / 100).toLocaleString("es"))}>+{corto(r * 100)}</button>
        ))}
      </div>
      <div className="cats" id="cats" role="group" aria-label="Categoría">
        {CATEGORIAS[tipo].map((c) => <button key={c} type="button" aria-pressed={c === cat} onClick={() => setCat(cat === c ? null : c)}>{c}</button>)}
      </div>
      <div className="row2">
        <input id="nota" placeholder="Nota (opcional): ej. luz de diciembre" maxLength={80} aria-label="Nota" value={nota} onChange={(e) => setNota(e.target.value)} />
        <button id="guardar" type="submit" disabled={!(centavos > 0)}>{tipo === "gasto" ? "Registrar pago" : "Registrar ingreso"}</button>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
    </form>
  );
}

function Calendario({ sel, setSel, alElegir }: Sel & { alElegir: () => void }) {
  const { datos, hoy, ver, setVer, fmt } = usePanel();
  const dias = diasDelMes(ver);
  const hueco = (new Date(`${ver}-01T12:00:00Z`).getUTCDay() + 6) % 7;
  const pd = porDia(datos, ver);
  const max = Math.max(1, ...[...pd.values()].map((v) => v.g));
  const venc = vencimientos(datos, ver);
  const nombre = MESES[+ver.slice(5) - 1]!;
  return (
    <div className="card">
      <div className="calhead">
        <h2 id="mesTit">{nombre} {ver.slice(0, 4)}</h2>
        <div>
          <button type="button" className="nav" id="prev" aria-label="Mes anterior" onClick={() => { setVer(moverMes(ver, -1)); setSel(null); }}>‹</button>
          <button type="button" className="nav" id="hoyBtn" onClick={() => { setVer(mesDe(hoy)); setSel(hoy); }}>Hoy</button>
          <button type="button" className="nav" id="next" aria-label="Mes siguiente" onClick={() => { setVer(moverMes(ver, 1)); setSel(null); }}>›</button>
        </div>
      </div>
      <div className="dow" aria-hidden="true">{["L", "M", "M", "J", "V", "S", "D"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="grid" id="cal">
        {Array.from({ length: hueco }, (_, i) => <span key={`v${i}`} className="day vac" />)}
        {Array.from({ length: dias }, (_, i) => i + 1).map((d) => {
          const k = `${ver}-${String(d).padStart(2, "0")}`;
          const v = pd.get(d);
          const vence = venc.get(d);
          const fondo = v?.g ? { background: `color-mix(in srgb,var(--red) ${Math.round(25 + (50 * v.g) / max)}%,var(--bg3))` } : undefined;
          return (
            <button key={k} type="button" data-k={k} style={fondo}
              className={`day${k === hoy ? " hoy" : ""}${k === sel ? " sel" : ""}${k > hoy ? " fut" : ""}`}
              aria-label={`${d} de ${nombre}${v ? `, gastado ${fmt(v.g)}` : ""}${vence ? `, vence: ${vence.join(", ")}` : ""}`}
              title={vence ? `Vence: ${vence.join(", ")}` : undefined}
              onClick={() => { const nuevo = sel === k ? null : k; setSel(nuevo); if (nuevo && nuevo !== hoy) alElegir(); }}>
              <b>{d}</b>{v?.i ? <i /> : null}{vence ? <em /> : null}<small>{v?.g ? corto(v.g) : ""}</small>
            </button>
          );
        })}
      </div>
      <div className="leyenda"><span>Monto gastado ese día</span><span>Hubo un ingreso</span><span>Vence un pago fijo o cuota</span></div>
    </div>
  );
}

function MeAlcanza({ verEjemplo }: { verEjemplo: () => void }) {
  const { datos, hoy, demo, fmt } = usePanel();
  const [res, setRes] = useState<{ nombre: string; precio: number } | null>(null);
  const precio = useRef<HTMLInputElement>(null);
  const r = res ? alcanza(datos, res.precio, hoy).alcance : null;
  const color = { teal: "var(--teal)", yel: "var(--yel)", red: "var(--red)" }[r?.color ?? "teal"];
  return (
    <section className="wrap" style={{ paddingBottom: 24 }} aria-labelledby="t-alcanza">
      <div className="card">
        <h3 id="t-alcanza">¿Me alcanza para…?</h3>
        <form className="addf" id="fAlc" autoComplete="off" style={{ margin: 0 }} onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const p = leerMonto(String(f.get("precio")));
          if (!p) { precio.current?.focus(); return; }
          setRes({ nombre: String(f.get("nombre")).trim(), precio: p });
        }}>
          <label className="w">Qué quiero comprar<input name="nombre" maxLength={50} placeholder="Ej. audífonos" /></label>
          <label>Precio<input name="precio" ref={precio} inputMode="decimal" placeholder="0" maxLength={14} /></label>
          <button id="qBtn" type="submit" style={{ minHeight: 48, padding: "0 20px", borderRadius: 12, background: "var(--yel)", color: "#141a33", font: "800 16px var(--hd)" }}>Ver si me alcanza</button>
        </form>
        <div id="res" aria-live="polite">
          {r && res && (
            <div style={{ marginTop: 14, padding: 14, borderRadius: 14, background: "var(--bg)", borderLeft: `5px solid ${color}` }}>
              <b style={{ display: "block", font: "800 26px var(--hd)", color }}>{r.titulo}</b>
              {res.nombre || "Esto"} · {fmt(res.precio)}. {r.texto}
              <p className="hint" style={{ margin: "6px 0 0" }}>Ya descontados: gastos, pagos pendientes y tu ahorro mínimo del mes.</p>
            </div>
          )}
        </div>
        {demo && <p className="hint" id="demoLinea" style={{ margin: "12px 0 0" }}><button type="button" style={{ textDecoration: "underline", padding: 0, minHeight: 32 }} onClick={verEjemplo}>Salir de los datos de ejemplo</button></p>}
      </div>
    </section>
  );
}

function Resumen() {
  const { datos, hoy, ver, fmt } = usePanel();
  const r = resumenMes(datos, ver, hoy);
  return (
    <section className="band alt" aria-label="Resumen del mes">
      <div className="wrap">
        <div className="kpis">
          <div className="in"><span>Entró este mes</span><b id="kIn">{fmt(r.i)}</b></div>
          <div className="out"><span>Salió este mes</span><b id="kOut">{fmt(r.g)}</b></div>
          <div><span>Balance</span><b id="kBal" style={{ color: r.balance < 0 ? "var(--red)" : undefined }}>{fmt(r.balance, true)}</b></div>
          <div><span>Promedio gastado por día</span><b id="kProm">{fmt(r.promedio)}</b></div>
        </div>
        <div className="uso"><div id="usoBar" style={{ width: `${Math.min(100, r.pct)}%` }} /></div>
        <p className="usoTxt" id="usoTxt">
          {r.base ? `Has usado el ${r.pct.toFixed(0)}% de ${r.deSueldo ? "tu sueldo" : "lo que entró"} (${fmt(r.base)}).${r.pct > 100 ? " Estás gastando más de lo que entra." : ""}`
            : "Registra un ingreso o pon tu sueldo en Ajustes para ver qué parte ya gastaste."}
        </p>
      </div>
    </section>
  );
}

function Lista({ sel, setSel }: Sel) {
  const { datos, ver, fmt, enviar, toast, confirmar } = usePanel();
  const barras = porCategoria(datos, ver);
  const g = barras.reduce((a, [, v]) => a + v, 0);
  const lis = ordenar(delMes(datos, ver).filter((m) => !sel || m.fecha === sel));
  const borrar = (m: Movimiento) => confirmar(
    `Se borrará por completo el ${m.tipo === "gasto" ? "pago" : "ingreso"} de ${fmt(m.monto)} (${m.categoria}${m.nota ? `, ${m.nota}` : ""}) del ${textoDiaMes(m.fecha)}. Deja de contar en tus totales, el calendario y el análisis.`,
    async () => {
      const r = await enviar("borrar", { tipo: "movimiento", id: m.id });
      if (!r) return;
      if (r.error) { toast(r.error); return; }
      toast(`Eliminado: ${fmt(m.monto)} de ${m.categoria}`, r.dato ? () => void deshacerBorrado(enviar, toast, "movimiento", r.dato!) : null);
    });
  let ultimo = "";
  return (
    <section className="band wrap cols" aria-label="Gastos y movimientos del mes">
      <div>
        <h3>En qué se va el dinero</h3>
        <div id="barras">
          {barras.length ? barras.map(([c, v]) => (
            <div className="bar" key={c}>
              <p><span>{c}</span><span>{fmt(v)} · {Math.round((v / g) * 100)}%</span></p>
              <div><div style={{ height: "100%", borderRadius: 99, width: `${(v / barras[0]![1]) * 100}%` }} /></div>
            </div>
          )) : <p className="vacio">Aún no hay gastos este mes.</p>}
        </div>
      </div>
      <div>
        <div className="listhead">
          <h3 id="listTit">{sel ? textoDia(sel) : "Movimientos del mes"}</h3>
          <button id="verTodo" type="button" hidden={!sel} onClick={() => setSel(null)}>Ver todo el mes</button>
        </div>
        <ul id="lista" aria-label="Movimientos">
          {lis.length ? lis.flatMap((m) => {
            const grupo = !sel && m.fecha !== ultimo ? [<li key={`g${m.fecha}`} className="diaGrupo">{textoDia(m.fecha)}</li>] : [];
            ultimo = m.fecha;
            const entra = m.tipo === "ingreso";
            return [...grupo,
              <li key={m.id} className="mov">
                <span className={`ico${entra ? " in" : ""}`} aria-hidden="true">{m.categoria[0]}</span>
                <div><p>{m.categoria}{m.nota ? ` · ${m.nota}` : ""}</p><p>{m.hora}</p></div>
                <strong className={entra ? "in" : ""}>{entra ? "+" : "−"}{fmt(m.monto)}</strong>
                <button type="button" className="del" aria-label="Borrar" onClick={() => borrar(m)}>×</button>
              </li>];
          }) : <li className="vacio">{sel ? "Nada registrado este día." : "Sin movimientos este mes. Escribe un monto arriba para empezar."}</li>}
        </ul>
      </div>
    </section>
  );
}

function Ajustes() {
  const { datos, enviar, toast } = usePanel();
  const guardarSueldo = async (texto: string) => {
    const c = leerMonto(texto) ?? 0;
    if (c === datos.sueldo) return;
    const r = await enviar("ajustes", { sueldo: aTexto(c) });
    if (r?.error) toast(r.error);
  };
  return (
    <section className="band wrap" aria-labelledby="t-ajustes">
      <h3 id="t-ajustes">Ajustes</h3>
      <div className="ajustes">
        <label>Sueldo mensual (para comparar)
          <input key={datos.sueldo} id="sueldo" inputMode="decimal" placeholder="Ej. 600" maxLength={14} defaultValue={paraCampo(datos.sueldo)}
            onBlur={(e) => void guardarSueldo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        </label>
        <label>Moneda
          <select id="moneda" value={datos.moneda} onChange={async (e) => { const r = await enviar("ajustes", { moneda: e.target.value }); if (r?.error) toast(r.error); }}>
            {MONEDAS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
      </div>
    </section>
  );
}

export function Dinero({ verEjemplo }: { verEjemplo: () => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const monto = useRef<HTMLInputElement>(null);
  const formulario = () => {
    document.getElementById("form")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    monto.current?.focus({ preventScroll: true });
  };
  return (
    <div id="vInicio">
      <section className="wrap hero" aria-label="Registrar y calendario">
        <Entrada sel={sel} setSel={setSel} monto={monto} />
        <Calendario sel={sel} setSel={setSel} alElegir={formulario} />
      </section>
      <MeAlcanza verEjemplo={verEjemplo} />
      <Resumen />
      <Lista sel={sel} setSel={setSel} />
      <Compromisos />
      <Ajustes />
    </div>
  );
}
