"use client";
import { useRef, useState } from "react";
import { leerMonto } from "@/lib/dinero";
import {
  acumuladoMeta, ahorroDelMes, ahorroIdeal, ahorroMinimo, ahorroTotal, animo, avanceMeta, fondoGeneral, MESES, mensajeAhorro, mesDe,
  metaEditable, MINIMO_POR_DEFECTO, paraCampo, racha, simbolo, textoDiaCorto, type Aporte, type Meta,
} from "@/lib/panel";
import { aTexto, deshacerBorrado, usePanel } from "./contexto";

function Anillo({ p, ok }: { p: number; ok: boolean }) {
  const r = 52, c = 2 * Math.PI * r, o = c * (1 - Math.min(p, 100) / 100);
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label={`${Math.floor(p)}% completado`}>
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--bg3)" strokeWidth="12" />
      <circle cx="60" cy="60" r={r} fill="none" stroke={ok ? "var(--yel)" : "var(--teal)"} strokeWidth="12" strokeLinecap="round"
        strokeDasharray={c.toFixed(1)} strokeDashoffset={o.toFixed(1)} transform="rotate(-90 60 60)" style={{ transition: "stroke-dashoffset .6s" }} />
      <text x="60" y="60" textAnchor="middle" dominantBaseline="central" fill="var(--ink)" style={{ font: "800 26px var(--hd)" }}>{Math.floor(p)}%</text>
    </svg>
  );
}

function Resumen() {
  const { datos, hoy, fmt } = usePanel();
  const tot = ahorroTotal(datos), gen = fondoGeneral(datos), min = ahorroMinimo(datos), ide = ahorroIdeal(datos), mes = ahorroDelMes(datos, mesDe(hoy));
  const tope = ide * 1.15;
  const n = racha(datos, hoy);
  return (
    <div className="card">
      <div className="aTot"><span>Ahorrado en total</span><b id="aTotal">{fmt(tot, true)}</b><span id="aGen">{datos.metas.length ? `${fmt(gen, true)} disponible para todas las metas` : ""}</span></div>
      <div className="aMes">
        <p id="aMesTxt">Este mes llevas {fmt(mes, true)} ahorrados</p>
        <div className="aBar" aria-hidden="true">
          <div id="aMesBar" style={{ width: `${Math.max(0, Math.min(100, (mes / tope) * 100))}%` }} />
          <i id="aMinMark" style={{ left: `${(min / tope) * 100}%` }} />
          <i id="aIdeMark" hidden={ide <= min} style={{ left: `${(ide / tope) * 100}%` }} />
        </div>
        <p className="usoTxt" id="aMarks">Las rayas marcan tu mínimo ({fmt(min)}){ide > min ? ` y tu ideal (${fmt(ide)})` : ""} del mes.</p>
        <p className="aMsg" id="aMsg">{mensajeAhorro(datos, hoy)}</p>
        <p className="aRacha" id="aRacha">{n ? `Llevas ${n} mes${n > 1 ? "es" : ""} seguido${n > 1 ? "s" : ""} cumpliendo el mínimo.` : ""}</p>
      </div>
    </div>
  );
}

function FormAhorro() {
  const { datos, pro, enviar, toast, fmt } = usePanel();
  const [dep, setDep] = useState(true);
  const [error, setError] = useState("");
  const monto = useRef<HTMLInputElement>(null);
  const metas = datos.metas.filter((m) => metaEditable(datos, m.id, pro));
  return (
    <form className="card aF" id="aForm" autoComplete="off" aria-label="Guardar o retirar ahorro" onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const f = new FormData(form);
      const c = leerMonto(String(f.get("monto")));
      if (!c) { monto.current?.focus(); return; }
      const meta = String(f.get("meta"));
      const antes = new Map(datos.metas.map((m) => [m.id, acumuladoMeta(datos, m.id)]));
      const r = await enviar("ahorro", { meta, sentido: dep ? "dep" : "ret", monto: aTexto(c), nota: String(f.get("nota")).trim() });
      setError(r?.error ?? "");
      if (!r || r.error) return;
      (form.elements.namedItem("monto") as HTMLInputElement).value = "";
      (form.elements.namedItem("nota") as HTMLInputElement).value = "";
      // ¿Con esto se completó una meta? Lo general cuenta para todas; lo de una meta, solo para esa.
      const suma = dep ? c : -c;
      const logro = datos.metas.find((m) => {
        const a = antes.get(m.id) ?? 0;
        const despues = meta && meta !== m.id ? a : Math.max(0, a + suma);
        return a < m.objetivo && despues >= m.objetivo;
      });
      toast(logro ? `¡Lo lograste! Completaste la meta ${logro.nombre}.` : dep ? `Guardaste ${fmt(c)}. ¡Bien hecho!` : `Retiro de ${fmt(c)} registrado`,
        r.id ? async () => { const b = await enviar("borrar", { tipo: "aporte", id: r.id }); if (b?.error) toast(b.error); } : null);
    }}>
      <div className="tipo" role="group" aria-label="Tipo de movimiento de ahorro">
        <button type="button" data-a="dep" aria-pressed={dep} onClick={() => { setDep(true); monto.current?.focus(); }}>Ahorrar</button>
        <button type="button" data-a="ret" aria-pressed={!dep} onClick={() => { setDep(false); monto.current?.focus(); }}>Retirar</button>
      </div>
      <label className="monto" htmlFor="aMonto" style={{ margin: "20px 0 0", flexDirection: "row", color: "inherit" }}>
        <span id="aSim">{simbolo(datos.moneda)}</span>
        <input id="aMonto" name="monto" ref={monto} inputMode="decimal" placeholder="0" maxLength={14} aria-label={dep ? "Monto a ahorrar" : "Monto a retirar"} />
      </label>
      <label>Para
        <select id="aMeta" name="meta">
          <option value="">Todas mis metas (fondo general)</option>
          {metas.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
        </select>
      </label>
      <label>Descripción u observación<input id="aNota" name="nota" maxLength={100} placeholder="Ej. parte del sueldo de diciembre" /></label>
      {error && <p className="err" role="alert">{error}</p>}
      <button id="aGuardar" type="submit" className={dep ? "" : "ret"}>{dep ? "Guardar ahorro" : "Registrar retiro"}</button>
    </form>
  );
}

function Metas() {
  const { datos, hoy, pro, enviar, toast, confirmar, fmt } = usePanel();
  const [editando, setEditando] = useState<Meta | null>(null);
  const [error, setError] = useState("");
  const nombre = useRef<HTMLInputElement>(null);
  const objetivo = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const bloqueadas = datos.metas.filter((m) => !metaEditable(datos, m.id, pro)).length;
  const puedeCrear = pro || datos.metas.length === 0;
  const reset = () => { setEditando(null); setError(""); form.current?.reset(); };

  return (
    <section className="band wrap" aria-labelledby="t-metas">
      <h3 id="t-metas">Mis metas</h3>
      {bloqueadas > 0 && (
        <p className="soloLectura" style={{ marginBottom: 18 }}>
          En el plan Gratis solo tu primera meta recibe ahorros. {bloqueadas === 1 ? "La otra queda" : `Las otras ${bloqueadas} quedan`} a la vista con lo que ya guardaste.
        </p>
      )}
      <div className="metas" id="metas">
        {datos.metas.length ? datos.metas.map((m) => {
          const a = avanceMeta(datos, m, hoy);
          const editable = metaEditable(datos, m.id, pro);
          return (
            <div key={m.id} className={`meta${a.ok ? " done" : ""}`}>
              <Anillo p={a.p} ok={a.ok} />
              <h4>{m.nombre}</h4>
              <div className="v">{fmt(a.acum)} <span>de {fmt(m.objetivo)}</span></div>
              {m.nota && <p className="e">{m.nota}</p>}
              <p className="m">{animo(a.p, a.falta, m.nombre, datos.moneda)}</p>
              {!a.ok && <p className="e">Ahorrando {fmt(a.ritmo)} al mes, llegas en {a.meses} mes{a.meses > 1 ? "es" : ""} ({MESES[+a.llega.slice(5) - 1]} {a.llega.slice(0, 4)}).</p>}
              <div className="acc">
                {editable && <button type="button" onClick={() => {
                  setEditando(m); setError("");
                  requestAnimationFrame(() => { form.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); nombre.current?.focus({ preventScroll: true }); });
                }}>Editar<span className="sr-only"> {m.nombre}</span></button>}
                <button type="button" onClick={() => confirmar(`Se borrará la meta ${m.nombre}. Lo que guardaste para ella pasa a contar para todas las metas.`, async () => {
                  const r = await enviar("borrar", { tipo: "meta", id: m.id });
                  if (!r) return;
                  if (r.error) { toast(r.error); return; }
                  if (editando?.id === m.id) reset();
                  toast(`Meta eliminada: ${m.nombre}`);
                })}>Eliminar<span className="sr-only"> {m.nombre}</span></button>
              </div>
            </div>
          );
        }) : <p className="vacio">Crea tu primera meta abajo.</p>}
      </div>
      {puedeCrear || editando ? (
        <form className="mF" id="mForm" ref={form} key={editando?.id ?? "nueva"} autoComplete="off" onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const n = String(f.get("nombre")).trim();
          const o = leerMonto(String(f.get("objetivo")));
          if (!n) { nombre.current?.focus(); return; }
          if (!o) { objetivo.current?.focus(); return; }
          const r = await enviar("meta", { id: editando?.id, nombre: n, objetivo: aTexto(o), nota: String(f.get("nota")).trim() });
          setError(r?.error ?? "");
          if (!r || r.error) return;
          toast(editando ? `Meta actualizada: ${n}` : `Meta creada: ${n}. ¡Vamos por ella!`);
          reset();
        }}>
          <label className="w"><span id="mFTit">{editando ? "Editar meta" : "Nueva meta"}</span><input id="mNom" name="nombre" ref={nombre} maxLength={60} placeholder="Ej. viaje" defaultValue={editando?.nombre} /></label>
          <label>Cuánto necesitas<input id="mObj" name="objetivo" ref={objetivo} inputMode="decimal" placeholder="0" maxLength={14} defaultValue={editando ? paraCampo(editando.objetivo) : ""} /></label>
          <label className="w">Nota (opcional)<input id="mNota" name="nota" maxLength={80} placeholder="Ej. para diciembre" defaultValue={editando?.nota} /></label>
          <button type="submit" id="mBtn">{editando ? "Guardar cambios" : "Crear meta"}</button>
          {editando && <button type="button" id="mCancel" onClick={reset}>Cancelar</button>}
          {error && <p className="err" role="alert">{error}</p>}
        </form>
      ) : <p className="soloLectura">El plan Gratis incluye 1 meta. Con Pro creas todas las que quieras.</p>}
    </section>
  );
}

function Ritmo() {
  const { datos, enviar, toast } = usePanel();
  const min = ahorroMinimo(datos), ide = ahorroIdeal(datos);
  const guardar = async (form: HTMLFormElement) => {
    const f = new FormData(form);
    const mi = leerMonto(String(f.get("min"))) || MINIMO_POR_DEFECTO;
    const id = Math.max(mi, leerMonto(String(f.get("ide"))) || mi);
    if (mi === min && id === ide) return;
    const r = await enviar("ajustes", { meta_ahorro: aTexto(mi), ahorro_ideal: aTexto(id) });
    if (r?.error) toast(r.error);
  };
  return (
    <div>
      <h3 id="t-ritmo">Tu ritmo de ahorro</h3>
      <form className="aAj" key={`${min}-${ide}`} onSubmit={(e) => { e.preventDefault(); void guardar(e.currentTarget); }}
        onBlur={(e) => void guardar(e.currentTarget)}>
        <label>Mínimo al mes<input id="aMin" name="min" inputMode="decimal" maxLength={14} defaultValue={paraCampo(min)} /></label>
        <label>Ideal al mes<input id="aIde" name="ide" inputMode="decimal" maxLength={14} defaultValue={paraCampo(ide)} /></label>
        <button type="submit" hidden>Guardar</button>
      </form>
      <p className="usoTxt">El dinero que guardas &quot;para todas las metas&quot; cuenta para cada una. Lo que guardas para una meta en particular solo cuenta para esa.</p>
    </div>
  );
}

function Historial() {
  const { datos, enviar, toast, confirmar, fmt } = usePanel();
  const nombreMeta = (a: Aporte) => datos.metas.find((m) => m.id === a.meta_id)?.nombre ?? "Todas las metas";
  return (
    <div>
      <h3 id="t-historial">Historial de ahorros</h3>
      <ul id="aLista" aria-labelledby="t-historial">
        {datos.aportes.length ? datos.aportes.map((a) => {
          const ret = a.monto < 0, monto = Math.abs(a.monto);
          return (
            <li key={a.id} className="mov">
              <span className={`ico${ret ? "" : " in"}`} aria-hidden="true">{ret ? "−" : "+"}</span>
              <div><p>{a.nota || (ret ? "Retiro" : "Ahorro")}</p><p>{nombreMeta(a)} · {textoDiaCorto(a.fecha)} {a.hora}</p></div>
              <strong className={ret ? "" : "in"}>{ret ? "−" : "+"}{fmt(monto)}</strong>
              <button type="button" className="del" aria-label="Eliminar" onClick={() => confirmar(
                `Se borrará por completo este ${ret ? "retiro" : "ahorro"} de ${fmt(monto)}${a.nota ? ` (${a.nota})` : ""}. Tus metas se recalculan.`, async () => {
                  const r = await enviar("borrar", { tipo: "aporte", id: a.id });
                  if (!r) return;
                  if (r.error) { toast(r.error); return; }
                  toast(`Eliminado: ${fmt(monto)}`, r.dato ? () => void deshacerBorrado(enviar, toast, "aporte", r.dato!) : null);
                })}>×</button>
            </li>
          );
        }) : <li className="vacio">Todavía no hay ahorros. Escribe un monto arriba y pulsa Guardar.</li>}
      </ul>
    </div>
  );
}

export function Ahorros() {
  return (
    <div id="vAhorros">
      <section className="wrap aHero" aria-label="Tu ahorro">
        <Resumen />
        <FormAhorro />
      </section>
      <Metas />
      <section className="band alt" aria-label="Ritmo e historial de ahorro">
        <div className="wrap cols">
          <Ritmo />
          <Historial />
        </div>
      </section>
    </div>
  );
}
