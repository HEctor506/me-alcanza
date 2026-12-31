"use client";
import { dinero } from "@/lib/dinero";
import type { Cobro, Datos } from "@/lib/panel";
import { Formulario } from "./Envio";
import { Borrar, caja, Campo, Editable, enlace, fechaCorta, menor, Monto, paraCampo, SoloLectura } from "./ui";

function FormCobro({ c, hoy, cerrar }: { c?: Cobro; hoy: string; cerrar?: () => void }) {
  return (
    <Formulario op="cobro" className="mt-4 flex basis-full flex-wrap items-end gap-3" alGuardar={cerrar}>
      {c && <input type="hidden" name="id" value={c.id} />}
      <Campo etiqueta="Quién te debe" name="persona" required maxLength={60} defaultValue={c?.persona} />
      <Monto etiqueta="Cuánto" name="monto" required defaultValue={c ? paraCampo(c.monto) : ""} />
      <Campo etiqueta="Desde cuándo" name="fecha" type="date" required defaultValue={c?.fecha ?? hoy} />
      <Campo etiqueta="Nota (opcional)" name="nota" maxLength={80} placeholder="Ej. le presté para el taxi" defaultValue={c?.nota} />
      <button className="boton">{c ? "Guardar" : "Agregar cobro"}</button>
      {cerrar && <button type="button" className={menor} onClick={cerrar}>Cancelar</button>}
    </Formulario>
  );
}

/** Dinero que otras personas te deben. No cuenta en «¿Me alcanza?» hasta que lo cobras. */
export function Cobros({ datos, hoy, pro }: { datos: Datos; hoy: string; pro: boolean }) {
  const cobros = datos.cobros ?? [];
  const porCobrar = cobros.filter((c) => !c.cobrado_en).reduce((a, c) => a + c.monto, 0);
  return (
    <section aria-labelledby="t-cobros" className={caja}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="t-cobros" className="text-2xl">Te deben</h2>
        {cobros.length > 0 && <p className="text-suave">Por cobrar <strong className="text-tinta">{dinero(porCobrar)}</strong></p>}
      </div>
      <p className="mt-1 text-sm text-suave">No cuenta como dinero libre hasta que lo cobras: al marcarlo se anota como ingreso.</p>
      {!pro && (cobros.length
        ? <SoloLectura>En el plan Gratis tus cobros quedan a la vista. Puedes borrarlos; para agregar, editar o marcar cobrado necesitas Pro.</SoloLectura>
        : <p className="mt-2 text-suave">Anota a quién le prestaste y cuánto. Es del plan Pro.</p>)}
      <ul className="mt-2">
        {cobros.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 border-b border-linea py-3">
            <Editable nombre={c.persona} puedeEditar={pro && !c.cobrado_en} formulario={(cerrar) => <FormCobro c={c} hoy={hoy} cerrar={cerrar} />} vista={<>
              <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                <p className={`truncate ${c.cobrado_en ? "text-suave line-through" : ""}`}>{c.persona} · {dinero(c.monto)}{c.nota && ` · ${c.nota}`}</p>
                <p className="text-sm text-suave">{c.cobrado_en ? `Cobrado el ${fechaCorta(c.cobrado_en)}` : `Desde el ${fechaCorta(c.fecha)}`}</p>
              </div>
              {pro && (
                <Formulario op="cobrado">
                  <input type="hidden" name="id" value={c.id} /><input type="hidden" name="cobrado" value={c.cobrado_en ? "no" : "si"} />
                  <button className={c.cobrado_en ? enlace : menor}>{c.cobrado_en ? "Deshacer" : "Ya me pagó"}<span className="sr-only"> {c.persona}</span></button>
                </Formulario>
              )}
              <Borrar tipo="cobro" id={c.id} pregunta={`¿Borrar el cobro a ${c.persona}?${c.cobrado_en ? " El ingreso ya anotado se queda." : ""}`} />
            </>} />
          </li>
        ))}
      </ul>
      {pro && <FormCobro hoy={hoy} />}
    </section>
  );
}
