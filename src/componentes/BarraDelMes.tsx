import type { Desglose } from "@/lib/calculo/me-alcanza";
import { dinero, type Centavos } from "@/lib/dinero";

/** El mes completo en una barra: lo comprometido, la compra y dónde se acaba el dinero. */
export function BarraDelMes({ desglose: d, precio }: { desglose: Desglose; precio: Centavos }) {
  const ocupado = d.gastado + d.porPagar + d.ahorro;
  const total = Math.max(d.base, ocupado + precio, 1);
  const queda = Math.max(0, d.base - ocupado - precio);
  const sePasa = ocupado + precio > d.base;

  const partes = [
    { nombre: "Gastado", valor: d.gastado, color: "bg-rojo" },
    { nombre: "Por pagar", valor: d.porPagar, color: "bg-coral" },
    { nombre: "Ahorro", valor: d.ahorro, color: "bg-azul-claro" },
    { nombre: "Esta compra", valor: precio, color: "bg-sol trama" },
    { nombre: "Te queda", valor: queda, color: "bg-turquesa" },
  ];

  return (
    <div>
      <div className="relative pt-7" aria-hidden="true">
        <div className="flex h-9 gap-0.5 overflow-hidden rounded-lg bg-noche">
          {partes.map((p) => (
            <div key={p.nombre} className={`${p.color} h-full shrink-0 transition-[width] duration-300`} style={{ width: `${(p.valor / total) * 100}%` }} />
          ))}
        </div>
        <div className="absolute bottom-[-6px] top-5 w-0.5 bg-tinta transition-[left] duration-300" style={{ left: `calc(${(d.base / total) * 100}% - 2px)` }}>
          <span className="absolute bottom-full right-0 whitespace-nowrap pb-0.5 text-xs font-semibold text-tinta">
            {sePasa ? "Hasta aquí te alcanza" : "Fin de mes"}
          </span>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
        {partes.map((p) => (
          <div key={p.nombre} className="flex items-center gap-2">
            <span className={`${p.color} size-3 shrink-0 rounded-sm`} aria-hidden="true" />
            <dt className="text-suave">{p.nombre}</dt>
            <dd className="cifra ml-auto">{dinero(p.valor)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
