import { ahorroAnual, precios } from "@/config/sitio";
import { dinero } from "@/lib/dinero";

/** Dónde pasar a Pro. Lleva a /pro/pagar, que abre el pago de Freemius con el correo de la cuenta. */
export function Precios() {
  const opcion = "flex min-h-13 flex-col justify-center rounded-2xl border border-linea px-4 py-3 hover:border-sol";
  return (
    <div className="space-y-3">
      <p>Pasa a Pro: metas sin límite, deudas en cuotas, «Te deben» y descarga a Excel.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <a href="/pro/pagar?ciclo=anual" className={`${opcion} border-sol`}>
          <span className="font-semibold">Pro al año: {dinero(precios.anual)}</span>
          <span className="text-sm text-suave">Ahorras {ahorroAnual}%</span>
        </a>
        <a href="/pro/pagar?ciclo=mensual" className={opcion}>
          <span className="font-semibold">Pro al mes: {dinero(precios.mensual)}</span>
          <span className="text-sm text-suave">Cancela cuando quieras</span>
        </a>
      </div>
      <p className="text-sm text-suave">El pago lo procesa Freemius en su página segura. Pagas en dólares y puedes cancelar la renovación aquí mismo.</p>
    </div>
  );
}
