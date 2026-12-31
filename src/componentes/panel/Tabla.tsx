"use client";
import { useState } from "react";
import {
  cuotasRestantes, filasTabla, mesDe, moverMes, nombreMes, ordenarFilas, textoDiaMes, textoDiaTabla,
  type FiltroTabla, type Orden,
} from "@/lib/panel";
import { deshacerBorrado, usePanel } from "./contexto";

const COLUMNAS = ["Fecha", "Hora", "Tipo", "Categoría", "Nota", "Monto", "Eliminar"];

export function Tabla() {
  const { datos, hoy, ver, setVer, pro, demo, fmt, enviar, toast, confirmar } = usePanel();
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<FiltroTabla>("");
  const [orden, setOrden] = useState<Orden>({ k: "fecha", d: -1 });
  const busca = q.trim().toLowerCase();
  const filas = ordenarFilas(filasTabla(datos, ver, filtro).filter((f) => !busca || `${f.categoria} ${f.nota}`.toLowerCase().includes(busca)), orden);
  const suma = (p: (f: (typeof filas)[number]) => boolean) => filas.filter(p).reduce((a, f) => a + f.monto, 0);

  let tot: [string, string, string?][];
  let nota = "";
  if (filtro === "deuda") {
    const falta = datos.deudas.reduce((a, x) => a + cuotasRestantes(datos, x) * x.cuota, 0);
    tot = [["Pagado de deudas", fmt(suma((f) => f.tipo === "Pagado")), "var(--teal)"], ["Pendiente este mes", fmt(suma((f) => f.tipo === "Pendiente")), "var(--yel)"], ["Te falta en total (cuotas)", fmt(falta), "var(--red)"]];
    nota = "Muestra los pagos de deudas que hiciste en el mes y las cuotas que todavía no pagas.";
  } else if (filtro === "cxc") {
    tot = [["Cobrado este mes", fmt(suma((f) => f.tipo === "Cobrado")), "var(--teal)"], ["Por cobrar", fmt(suma((f) => f.tipo === "Por cobrar")), "var(--yel)"],
      ["Personas que te deben", String(new Set(datos.cobros.filter((c) => !c.cobrado_en).map((c) => c.persona)).size)]];
    nota = "Lo que te deben aparece aunque sea de otro mes, con la fecha desde la que te lo deben. Los cobros son los de este mes.";
  } else {
    const i = suma((f) => f.signo === "+"), g = suma((f) => f.signo === "−");
    tot = [["Ingresos", fmt(i), "var(--teal)"], ["Pagos", fmt(g), "var(--red)"], ["Balance", fmt(i - g, true), i - g < 0 ? "var(--red)" : undefined]];
  }

  const ordenarPor = (k: Orden["k"]) => setOrden(orden.k === k ? { k, d: (-orden.d) as 1 | -1 } : { k, d: k === "fecha" || k === "monto" ? -1 : 1 });
  const cabecera = (k: Orden["k"], texto: string) => (
    <button type="button" data-o={orden.k === k ? (orden.d > 0 ? "↑" : "↓") : ""} onClick={() => ordenarPor(k)}
      aria-label={`${texto}${orden.k === k ? (orden.d > 0 ? ", de menor a mayor" : ", de mayor a menor") : ""}`}>{texto}</button>
  );
  const borrar = (id: string) => {
    const m = datos.movimientos.find((x) => x.id === id);
    if (!m) return;
    confirmar(`Se borrará por completo el ${m.tipo === "gasto" ? "pago" : "ingreso"} de ${fmt(m.monto)} (${m.categoria}${m.nota ? `, ${m.nota}` : ""}) del ${textoDiaMes(m.fecha)}. Deja de contar en tus totales, el calendario y el análisis.`, async () => {
      const r = await enviar("borrar", { tipo: "movimiento", id });
      if (!r) return;
      if (r.error) { toast(r.error); return; }
      toast(`Eliminado: ${fmt(m.monto)} de ${m.categoria}`, r.dato ? () => void deshacerBorrado(enviar, toast, "movimiento", r.dato!) : null);
    });
  };

  return (
    <div id="vTabla">
      <section className="wrap" style={{ paddingBottom: 32 }} aria-labelledby="tTit">
        <div className="thead">
          <h2 id="tTit">Tabla de {nombreMes(ver)}</h2>
          <div>
            <button type="button" className="nav" id="tPrev" aria-label="Mes anterior" onClick={() => setVer(moverMes(ver, -1))}>‹</button>
            <button type="button" className="nav" id="tHoy" style={{ width: "auto", padding: "0 12px", fontSize: 14, fontWeight: 600 }} onClick={() => setVer(mesDe(hoy))}>Este mes</button>
            <button type="button" className="nav" id="tNext" aria-label="Mes siguiente" onClick={() => setVer(moverMes(ver, 1))}>›</button>
          </div>
        </div>
        <div className="tfil">
          <input id="tBus" type="search" placeholder="Buscar por categoría o nota" aria-label="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
          <select id="tTipo" aria-label="Tipo" value={filtro} onChange={(e) => setFiltro(e.target.value as FiltroTabla)}>
            <option value="">Pagos e ingresos</option><option value="gasto">Solo pagos</option><option value="ingreso">Solo ingresos</option><option value="deuda">Deudas</option><option value="cxc">Por cobrar</option>
          </select>
        </div>
        <p className="usoTxt" id="tNota" style={{ margin: "-6px 0 14px" }}>{nota}</p>
        <div className="ttot">
          <div><span>Registros</span><b id="tCnt">{filas.length}</b></div>
          {tot.map(([l, v, c]) => <div key={l}><span>{l}</span><b style={{ color: c }}>{v}</b></div>)}
        </div>
        {pro && !demo ? <a className="proLink" href="/panel/exportar" download>Descargar para Excel</a>
          : <span className="proNo">{demo ? "Con tus datos podrás descargarlo para Excel." : "Descargar para Excel es del plan Pro."}</span>}
        <div className="tw">
          <table className="stack" id="tablaMes">
            <thead>
              <tr>
                <th>{cabecera("fecha", "Fecha")}</th><th>Hora</th><th>{cabecera("tipo", "Tipo")}</th><th>{cabecera("categoria", "Categoría")}</th><th>Nota</th>
                <th className="n">{cabecera("monto", "Monto")}</th><th><span className="sr-only">Eliminar</span></th>
              </tr>
            </thead>
            <tbody id="tBody">
              {filas.length ? filas.map((f, i) => (
                <tr key={f.id ?? `p${i}`}>
                  <td data-l={COLUMNAS[0]}>{textoDiaTabla(f.fecha)}</td>
                  <td data-l={COLUMNAS[1]}>{f.id ? f.hora : ""}</td>
                  <td data-l={COLUMNAS[2]}><span className={`tag ${f.c}`}>{f.tipo}</span></td>
                  <td data-l={COLUMNAS[3]}>{f.categoria}</td>
                  <td data-l={COLUMNAS[4]}>{f.nota}</td>
                  <td data-l={COLUMNAS[5]} className={`n${f.signo === "+" ? " in" : ""}`} style={f.id ? undefined : { color: "var(--yel)" }}>{f.signo}{fmt(f.monto)}</td>
                  <td data-l={COLUMNAS[6]}>{f.id ? <button type="button" className="del" aria-label="Eliminar movimiento" onClick={() => borrar(f.id!)}>×</button> : null}</td>
                </tr>
              )) : (
                <tr><td colSpan={7} className="vacio">
                  {busca ? "Ningún registro coincide con la búsqueda." : filtro === "deuda" ? "No hay pagos ni cuotas de deudas en este mes."
                    : filtro === "cxc" ? "Nadie te debe y no hubo cobros este mes." : filtro ? "Ningún movimiento de este tipo en el mes." : "No hay movimientos en este mes."}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
