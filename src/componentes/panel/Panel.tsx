"use client";
import "./panel.css";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { leerMonto } from "@/lib/dinero";
import { datosDeEjemplo, MINIMO_POR_DEFECTO, MONEDAS, plata, type Datos } from "@/lib/panel";
import { operar, type Resultado } from "@/lib/servidor/acciones-panel";
import { Ahorros } from "./Ahorros";
import { Cabecera, type Cuenta } from "./Cabecera";
import { aTexto, Ctx, horaLocal, usePanel, type Contexto, type Deshacer } from "./contexto";
import { Dinero } from "./Dinero";
import { Tabla } from "./Tabla";

export type Vista = "Inicio" | "Tabla" | "Ahorros";
// La vista vive en el #hash (como en la referencia). Se guarda aparte porque, al terminar de guardar,
// Next puede reescribir la dirección sin el #hash y no queremos que la vista salte a Dinero.
let hashVisto: string | null = null;
const leerHash = () => (hashVisto ??= location.hash);
const alCambiarRuta = (avisar: () => void) => {
  hashVisto = location.hash;
  const cambio = () => { hashVisto = location.hash; avisar(); };
  addEventListener("hashchange", cambio);
  return () => { removeEventListener("hashchange", cambio); hashVisto = null; };
};
const vistaDe = (h: string): Vista => (h === "#tabla" ? "Tabla" : h === "#ahorros" ? "Ahorros" : "Inicio");

/** Bienvenida: solo la primera vez (como en la referencia). */
function Bienvenida({ demo }: { demo: () => void }) {
  const { enviar } = usePanel();
  const [error, setError] = useState("");
  return (
    <section className="wrap" id="intro" aria-labelledby="t-intro">
      <div className="card">
        <h3 id="t-intro">Empecemos (30 segundos)</h3>
        <p className="hint">Con esto la app calcula si te alcanza. Puedes cambiarlo después.</p>
        <form autoComplete="off" onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const min = leerMonto(String(f.get("aho"))) || MINIMO_POR_DEFECTO;
          const r = await enviar("ajustes", {
            moneda: String(f.get("moneda")), sueldo: aTexto(leerMonto(String(f.get("sueldo"))) ?? 0),
            meta_ahorro: aTexto(min), ahorro_ideal: aTexto(Math.max(min, 2 * MINIMO_POR_DEFECTO)), listo: "si",
          });
          setError(r?.error ?? "");
          if (r && !r.error) scrollTo(0, 0);
        }}>
          <label>Moneda<select name="moneda" defaultValue="USD">{MONEDAS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          <label>Sueldo o ingreso mensual<input name="sueldo" inputMode="decimal" placeholder="Ej. 600" /></label>
          <label>Quiero ahorrar al mes<input name="aho" inputMode="decimal" placeholder="Ej. 50" /></label>
          {error && <p className="err" role="alert">{error}</p>}
          <button type="submit">Empezar</button>
        </form>
        <button type="button" style={{ width: "100%", marginTop: 10 }} onClick={demo}>Ver con datos de ejemplo</button>
      </div>
    </section>
  );
}

export function Panel({ datos: reales, hoy, pro, cuenta }: { datos: Datos; hoy: string; pro: boolean; cuenta: Cuenta }) {
  const vista = vistaDe(useSyncExternalStore(alCambiarRuta, leerHash, () => ""));
  // Si Next quitó el #hash al refrescar los datos, se vuelve a poner para que recargar no cambie de vista.
  useEffect(() => { if (hashVisto && location.hash !== hashVisto) history.replaceState(history.state, "", hashVisto); });
  const [ver, setVer] = useState(hoy.slice(0, 7));
  const [demo, setDemo] = useState<Datos | null>(null);
  const [aviso, setAviso] = useState<{ msg: string; deshacer: Deshacer; n: number } | null>(null);
  const [pregunta, setPregunta] = useState<{ msg: string; si: () => void } | null>(null);
  const [, iniciar] = useTransition();
  const dialogo = useRef<HTMLDialogElement>(null);
  const datos = demo ?? reales;

  // El aviso se va solo: 6 s si se puede deshacer, 3 s si no.
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.deshacer ? 6000 : 3000);
    return () => clearTimeout(t);
  }, [aviso]);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (pregunta && !d.open) d.showModal();
    if (!pregunta && d.open) d.close();
  }, [pregunta]);

  const toast = useCallback((msg: string, deshacer: Deshacer = null) => setAviso((a) => ({ msg, deshacer, n: (a?.n ?? 0) + 1 })), []);
  const enviar = useCallback<Contexto["enviar"]>((op, campos = {}) => new Promise<Resultado | null>((resolve) => {
    if (demo) { toast("Son datos de ejemplo: no se guardan."); resolve(null); return; }
    const fd = new FormData();
    fd.set("op", op);
    for (const [k, v] of Object.entries(campos)) if (v !== undefined && v !== null) fd.set(k, String(v));
    iniciar(async () => {
      try {
        resolve(await operar(fd));
      } catch {
        resolve({ error: "No hay conexión. Intenta de nuevo." });
      }
    });
  }), [demo, toast]);

  const ctx = useMemo<Contexto>(() => ({
    datos, hoy, pro, demo: Boolean(demo), ver, setVer, enviar, toast,
    confirmar: (msg, si) => setPregunta({ msg, si }),
    fmt: (c, signo) => plata(c, datos.moneda, signo),
  }), [datos, hoy, pro, demo, ver, enviar, toast]);

  const intro = !(datos.listo || datos.movimientos.length || demo);
  const verEjemplo = () => {
    if (demo) { setDemo(null); return; }
    if (reales.movimientos.length || reales.fijos.length || reales.deudas.length) { toast("Ya tienes datos. El ejemplo es para una app vacía."); return; }
    setDemo(datosDeEjemplo(hoy, horaLocal()));
    scrollTo(0, 0);
  };

  return (
    <Ctx.Provider value={ctx}>
      <div className="mea">
        <Cabecera vista={vista} intro={intro} cuenta={cuenta} />
        <main id="contenido">
          {intro ? <Bienvenida demo={verEjemplo} /> : <>
            {vista === "Inicio" && <Dinero verEjemplo={verEjemplo} />}
            {vista === "Tabla" && <Tabla />}
            {vista === "Ahorros" && <Ahorros />}
          </>}
        </main>
        {!intro && <footer className="wrap" id="pie">{demo ? "Estos son datos de ejemplo: nada de esto se guarda." : "Tus movimientos se guardan en tu cuenta: los ves en cualquier dispositivo. Solo tú puedes verlos."}</footer>}

        <dialog id="conf" ref={dialogo} aria-labelledby="cfTit" onClose={() => setPregunta(null)}
          onClick={(e) => { if (e.target === e.currentTarget) setPregunta(null); }}>
          <h3 id="cfTit">¿Seguro que deseas eliminarlo?</h3>
          <p id="cfMsg">{pregunta?.msg}</p>
          <div>
            <button id="cfNo" type="button" autoFocus onClick={() => setPregunta(null)}>Cancelar</button>
            <button id="cfSi" type="button" onClick={() => { const si = pregunta?.si; setPregunta(null); si?.(); }}>Sí, eliminar</button>
          </div>
        </dialog>
        <div id="toast" role="status" className={aviso ? "on" : ""}>
          <span id="tMsg">{aviso?.msg}</span>
          {aviso?.deshacer && <button id="tBtn" type="button" onClick={() => { aviso.deshacer?.(); setAviso(null); }}>Deshacer</button>}
        </div>
      </div>
    </Ctx.Provider>
  );
}
