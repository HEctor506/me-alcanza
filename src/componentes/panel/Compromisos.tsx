"use client";
import { dinero } from "@/lib/dinero";
import { cuotasRestantes, pendienteDe, type Datos, type Deuda, type Fijo } from "@/lib/panel";
import { Formulario } from "./Envio";
import { Borrar, caja, Campo, Editable, menor, Monto, paraCampo, SoloLectura } from "./ui";

function estado(datos: Datos, id: string, hoy: string) {
  const p = pendienteDe(datos, id, hoy);
  const debe = p.delMes + p.vencidos;
  return { debe, atrasado: p.vencidos > 0, texto: p.vencidos ? `debes ${dinero(debe)} con atrasos` : debe ? "pendiente este mes" : "al día" };
}

function FormFijo({ f, cerrar }: { f?: Fijo; cerrar?: () => void }) {
  return (
    <Formulario op="fijo" className="mt-4 flex basis-full flex-wrap items-end gap-3" alGuardar={cerrar}>
      {f && <input type="hidden" name="id" value={f.id} />}
      <Campo etiqueta="Nombre del gasto fijo" name="nombre" required maxLength={60} defaultValue={f?.nombre} />
      <Monto etiqueta="Monto mensual" name="monto" required defaultValue={f ? paraCampo(f.monto) : ""} />
      <Campo etiqueta="Día de pago" name="dia" type="number" min={1} max={31} required defaultValue={f?.dia} />
      <button className="boton">{f ? "Guardar" : "Agregar"}</button>
      {cerrar && <button type="button" className={menor} onClick={cerrar}>Cancelar</button>}
    </Formulario>
  );
}

export function GastosFijos({ datos, hoy }: { datos: Datos; hoy: string }) {
  return (
    <section aria-labelledby="t-fijos" className={caja}>
      <h2 id="t-fijos" className="text-2xl">Gastos fijos</h2>
      <ul className="mt-2">
        {datos.fijos.map((f) => {
          const e = estado(datos, f.id, hoy);
          return (
            <li key={f.id} className="flex flex-wrap items-center gap-2 border-b border-linea py-3">
              <Editable nombre={f.nombre} formulario={(cerrar) => <FormFijo f={f} cerrar={cerrar} />} vista={<>
                <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                  <p className="truncate">{f.nombre} · {dinero(f.monto)}</p>
                  <p className={`text-sm ${e.atrasado ? "text-coral" : "text-suave"}`}>Día {f.dia} · {e.texto}</p>
                </div>
                {e.debe > 0 && <Formulario op="pagar"><input type="hidden" name="id" value={f.id} /><button className={menor}>Marcar pagado<span className="sr-only"> {f.nombre}</span></button></Formulario>}
                <Borrar tipo="fijo" id={f.id} pregunta={`¿Borrar ${f.nombre}? Los pagos ya anotados se quedan.`} />
              </>} />
            </li>
          );
        })}
      </ul>
      {datos.fijos.length === 0 && <p className="text-suave">Agrega arriendo, internet, luz u otros pagos de cada mes.</p>}
      <FormFijo />
    </section>
  );
}

function FormDeuda({ x, hoy, cerrar }: { x?: Deuda; hoy: string; cerrar?: () => void }) {
  return (
    <Formulario op="deuda" className="mt-4 flex basis-full flex-wrap items-end gap-3" alGuardar={cerrar}>
      {x && <input type="hidden" name="id" value={x.id} />}
      <Campo etiqueta="Qué debes" name="nombre" required maxLength={60} placeholder="Ej. celular a cuotas" defaultValue={x?.nombre} />
      <Monto etiqueta="Cuota mensual" name="cuota" required defaultValue={x ? paraCampo(x.cuota) : ""} />
      <Campo etiqueta="Total de cuotas" name="cuotas" type="number" min={1} max={600} required defaultValue={x?.cuotas} />
      <Campo etiqueta="Cuotas ya pagadas" name="pagadas_antes" type="number" min={0} max={599} required defaultValue={x?.pagadas_antes ?? 0} />
      <Campo etiqueta="Día de pago" name="dia" type="number" min={1} max={31} required defaultValue={x?.dia} />
      <Campo etiqueta="Primera cuota pendiente" name="desde" type="month" required defaultValue={x?.desde.slice(0, 7) ?? hoy.slice(0, 7)} />
      <button className="boton">{x ? "Guardar" : "Agregar deuda"}</button>
      {cerrar && <button type="button" className={menor} onClick={cerrar}>Cancelar</button>}
    </Formulario>
  );
}

export function Deudas({ datos, hoy, pro }: { datos: Datos; hoy: string; pro: boolean }) {
  const deudas = datos.deudas ?? [];
  const total = deudas.reduce((a, x) => a + cuotasRestantes(datos, x) * x.cuota, 0);
  return (
    <section aria-labelledby="t-deudas" className={caja}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="t-deudas" className="text-2xl">Deudas</h2>
        {deudas.length > 0 && <p className="text-suave">Te falta pagar <strong className="text-tinta">{dinero(total)}</strong></p>}
      </div>
      {!pro && (deudas.length ? (
        <SoloLectura>En el plan Gratis tus deudas quedan a la vista y siguen contando en «¿Me alcanza?». Puedes marcar cuotas pagadas o borrarlas; para agregar o editar necesitas Pro.</SoloLectura>
      ) : <p className="mt-2 text-suave">Lleva tus compras a cuotas y préstamos: cuántas cuotas faltan y qué se venció. Es del plan Pro.</p>)}
      <ul className="mt-2">
        {deudas.map((x) => {
          const quedan = cuotasRestantes(datos, x);
          const e = estado(datos, x.id, hoy);
          return (
            <li key={x.id} className="flex flex-wrap items-center gap-2 border-b border-linea py-3">
              <Editable nombre={x.nombre} puedeEditar={pro} formulario={(cerrar) => <FormDeuda x={x} hoy={hoy} cerrar={cerrar} />} vista={<>
                <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                  <p className="truncate">{x.nombre} · {dinero(x.cuota)} al mes</p>
                  <p className={`text-sm ${e.atrasado ? "text-coral" : "text-suave"}`}>
                    {quedan ? `Faltan ${quedan} de ${x.cuotas} cuotas · día ${x.dia} · ${e.texto}` : "Pagada por completo"}
                  </p>
                </div>
                {quedan > 0 && e.debe > 0 && (
                  <Formulario op="pagar_deuda"><input type="hidden" name="id" value={x.id} /><button className={menor}>Pagar cuota<span className="sr-only"> de {x.nombre}</span></button></Formulario>
                )}
                <Borrar tipo="deuda" id={x.id} pregunta={`¿Borrar la deuda ${x.nombre}? Las cuotas ya anotadas se quedan como gastos.`} />
              </>} />
            </li>
          );
        })}
      </ul>
      {pro && <FormDeuda hoy={hoy} />}
    </section>
  );
}
