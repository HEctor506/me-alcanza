"use client";
import { useId, useState } from "react";
import { desglosar, meAlcanza, type Mes, type Respuesta } from "@/lib/calculo/me-alcanza";
import { diasRestantes, hoyEnEcuador } from "@/lib/calculo/fechas";
import { dinero, leerMonto } from "@/lib/dinero";
import { contar } from "@/lib/navegador";
import { BarraDelMes } from "./BarraDelMes";

const EJEMPLO = { precio: "45", ingreso: "600", gastado: "177", porPagar: "65", ahorro: "50" };
type Campo = keyof typeof EJEMPLO;

const CAMPOS: { id: Exclude<Campo, "precio">; etiqueta: string }[] = [
  { id: "ingreso", etiqueta: "Te entra al mes" },
  { id: "gastado", etiqueta: "Ya gastaste" },
  { id: "porPagar", etiqueta: "Te falta pagar" },
  { id: "ahorro", etiqueta: "Quieres ahorrar" },
];

function mensaje(r: Respuesta): { titulo: string; detalle: string; color: string } {
  const junta = (meses: number | null) =>
    meses ? ` Con tu ahorro mensual lo juntas en ${meses} ${meses === 1 ? "mes" : "meses"}.` : "";
  switch (r.estado) {
    case "sin_datos":
      return { titulo: "Falta un dato", detalle: "Escribe cuánto te entra al mes.", color: "text-sol" };
    case "alcanza":
      return {
        titulo: "Sí te alcanza",
        detalle: r.queda ? `Te quedarían ${dinero(r.queda)} hasta fin de mes.` : "Justo: no te quedaría nada hasta fin de mes.",
        color: "text-turquesa",
      };
    case "con_ahorro":
      return { titulo: "Solo tocando tu ahorro", detalle: `Te faltan ${dinero(r.falta)} de dinero libre.${junta(r.meses)}`, color: "text-sol" };
    case "no_alcanza":
      return { titulo: "Todavía no", detalle: `Te faltan ${dinero(r.falta)}.${junta(r.meses)}`, color: "text-coral" };
  }
}

export function Calculadora() {
  const base = useId();
  const [valores, setValores] = useState(EJEMPLO);
  const [tocada, setTocada] = useState(false);

  const cambiar = (campo: Campo, valor: string) => {
    setValores((v) => ({ ...v, [campo]: valor }));
    setTocada(true);
    contar("demo_usada");
  };

  // Un campo vacío del mes cuenta como cero; el precio sí es obligatorio.
  const leido = (campo: Campo) => (valores[campo].trim() === "" ? 0 : leerMonto(valores[campo]));
  const [precio, ingreso, gastado, porPagar, ahorro] = [leido("precio"), leido("ingreso"), leido("gastado"), leido("porPagar"), leido("ahorro")];
  const invalido = { precio: precio === null, ingreso: ingreso === null, gastado: gastado === null, porPagar: porPagar === null, ahorro: ahorro === null };

  let salida: { titulo: string; detalle: string; color: string };
  let barra: React.ReactNode = null;
  if (precio === null || ingreso === null || gastado === null || porPagar === null || ahorro === null) {
    salida = { titulo: "Revisa los números", detalle: "Hay un monto que no se entiende. Escribe solo la cantidad, por ejemplo 45.50.", color: "text-sol" };
  } else if (precio === 0) {
    salida = { titulo: "¿Cuánto cuesta?", detalle: "Escribe el precio de lo que quieres comprar.", color: "text-sol" };
  } else {
    const mes: Mes = {
      ingresos: 0, sueldo: ingreso, gastado, pendientes: { delMes: porPagar, vencidos: 0 },
      metaAhorro: ahorro, ahorradoEsteMes: 0, ahorroTotal: 0,
    };
    const r = meAlcanza(precio, mes, diasRestantes(hoyEnEcuador()));
    salida = mensaje(r);
    if (r.estado !== "sin_datos") barra = <BarraDelMes desglose={desglosar(mes)} precio={precio} />;
  }

  return (
    <section aria-labelledby={`${base}-t`} className="rounded-3xl bg-noche-2 p-5 sm:p-7">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id={`${base}-t`} className="text-xl">Pruébalo aquí</h2>
        <p className="text-sm text-suave">{tocada ? "Sin cuenta" : "Ejemplo: pon tus números"}</p>
      </div>

      <label htmlFor={`${base}-precio`} className="mt-5 block text-suave">¿Cuánto cuesta lo que quieres?</label>
      <div className="cifra flex items-baseline gap-2 border-b-2 border-linea text-5xl focus-within:border-sol sm:text-6xl">
        <span className="text-suave" aria-hidden="true">$</span>
        <input
          id={`${base}-precio`} inputMode="decimal" autoComplete="off" maxLength={14} value={valores.precio}
          onChange={(e) => cambiar("precio", e.target.value)} aria-invalid={invalido.precio || undefined}
          className="w-full min-w-0 bg-transparent py-1 outline-none"
        />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        {CAMPOS.map((c) => (
          <div key={c.id}>
            <label htmlFor={`${base}-${c.id}`} className="mb-1 block text-sm text-suave">{c.etiqueta}</label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-suave" aria-hidden="true">$</span>
              <input
                id={`${base}-${c.id}`} inputMode="decimal" autoComplete="off" maxLength={14} placeholder="0" value={valores[c.id]}
                onChange={(e) => cambiar(c.id, e.target.value)} aria-invalid={invalido[c.id] || undefined}
                className="campo pl-8!"
              />
            </div>
          </div>
        ))}
      </div>

      <div role="status" className="mt-6 min-h-24">
        <p className={`cifra text-3xl leading-none sm:text-4xl ${salida.color}`}>{salida.titulo}</p>
        <p className="mt-2">{salida.detalle}</p>
      </div>
      {barra}
      <p className="mt-5 text-sm text-suave">Se calcula en tu dispositivo. Tus números no se envían ni se guardan.</p>
    </section>
  );
}
