"use client";
import { dinero } from "@/lib/dinero";
import { guardadoEn, metaEditable, type Datos, type Meta } from "@/lib/panel";
import { Formulario } from "./Envio";
import { Borrar, caja, Campo, Editable, enlace, fechaCorta, menor, Monto, paraCampo, SoloLectura } from "./ui";

function FormMeta({ t, cerrar }: { t?: Meta; cerrar?: () => void }) {
  return (
    <Formulario op="meta" className="mt-3 flex flex-wrap items-end gap-3" alGuardar={cerrar}>
      {t && <input type="hidden" name="id" value={t.id} />}
      <Campo etiqueta={t ? "Nombre de la meta" : "Nueva meta"} name="nombre" required maxLength={60} placeholder="Ej. viaje" defaultValue={t?.nombre} />
      <Monto etiqueta="Cuánto necesitas" name="objetivo" required defaultValue={t ? paraCampo(t.objetivo) : ""} />
      <button className="boton">{t ? "Guardar" : "Crear meta"}</button>
      {cerrar && <button type="button" className={menor} onClick={cerrar}>Cancelar</button>}
    </Formulario>
  );
}

export function Ahorro({ datos, pro }: { datos: Datos; pro: boolean }) {
  const nombreMeta = new Map(datos.metas.map((t) => [t.id, t.nombre]));
  const bloqueadas = datos.metas.filter((t) => !metaEditable(datos, t.id, pro)).length;
  return (
    <section aria-labelledby="t-ahorro" className={caja}>
      <h2 id="t-ahorro" className="text-2xl">Tu sueldo y ahorro</h2>
      <Formulario op="ajustes" key={`${datos.sueldo}-${datos.meta_ahorro}`} className="mt-4 flex flex-wrap items-end gap-3">
        <Monto etiqueta="Sueldo o ingreso mensual" name="sueldo" defaultValue={paraCampo(datos.sueldo)} />
        <Monto etiqueta="Quiero ahorrar al mes" name="meta_ahorro" defaultValue={paraCampo(datos.meta_ahorro)} />
        <button className="boton">Guardar</button>
      </Formulario>

      <h3 className="mt-8 text-lg">{pro || datos.metas.length > 1 ? "Tus metas" : "Tu meta"}</h3>
      {bloqueadas > 0 && (
        <SoloLectura>En el plan Gratis solo tu primera meta recibe ahorros. {bloqueadas === 1 ? "La otra queda" : `Las otras ${bloqueadas} quedan`} a la vista con lo que ya guardaste.</SoloLectura>
      )}
      {datos.metas.map((t) => {
        const junto = guardadoEn(datos, t.id);
        const editable = metaEditable(datos, t.id, pro);
        return (
          <div key={t.id} className="mt-3 border-b border-linea pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <Editable nombre={t.nombre} puedeEditar={editable} formulario={(cerrar) => <div className="basis-full"><FormMeta t={t} cerrar={cerrar} /></div>} vista={
                <p className="min-w-0 flex-1">{t.nombre}: <strong>{dinero(junto)}</strong> de {dinero(t.objetivo)}{junto >= t.objetivo && <span className="text-turquesa"> · ¡Lo lograste!</span>}</p>
              } />
            </div>
            <progress className="mt-1 h-3 w-full accent-turquesa" max={t.objetivo} value={Math.min(junto, t.objetivo)} aria-label={`Avance de ${t.nombre}`} />
            {editable && (
              <Formulario op="aportar" className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={t.id} />
                <Monto etiqueta={`Monto para ${t.nombre}`} name="monto" required />
                <button className={menor} name="sentido" value="guardar">Guardar</button>
                <button className={menor} name="sentido" value="retirar">Retirar</button>
              </Formulario>
            )}
            <Borrar tipo="meta" id={t.id} texto="Borrar meta" className={`${enlace} mt-2`}
              pregunta={`¿Borrar la meta ${t.nombre}? Lo que guardaste en ella vuelve a contar como dinero libre.`} />
          </div>
        );
      })}
      {(pro || datos.metas.length === 0) ? <FormMeta /> : <p className="mt-3 text-suave">El plan Gratis incluye 1 meta. Con Pro creas todas las que quieras.</p>}

      {datos.aportes.length > 0 && (
        <details className="mt-6">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">Historial de ahorro ({datos.aportes.length})</summary>
          <ul className="max-h-72 overflow-y-auto" tabIndex={0} aria-label="Historial de ahorro">
            {datos.aportes.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2 border-b border-linea py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{fechaCorta(a.fecha)} · {nombreMeta.get(a.meta_id ?? "") ?? "Ahorro"}</span>
                <strong className={a.monto < 0 ? "text-coral" : "text-turquesa"}>{a.monto < 0 ? "Retiro " : "+"}{dinero(Math.abs(a.monto))}</strong>
                <Borrar tipo="aporte" id={a.id} pregunta={`¿Borrar este ${a.monto < 0 ? "retiro" : "aporte"} de ${dinero(Math.abs(a.monto))}?`} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
