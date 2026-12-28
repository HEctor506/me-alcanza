import { Calculadora } from "@/componentes/Calculadora";
import { ListaEspera } from "@/componentes/ListaEspera";
import { Pie } from "@/componentes/Pie";
import { Visita } from "@/componentes/Visita";
import { preguntas } from "@/config/preguntas";
import { ahorroAnual, precios, sitio } from "@/config/sitio";
import { desglosar } from "@/lib/calculo/me-alcanza";
import { dinero } from "@/lib/dinero";

const FUNCIONES: { titulo: string; texto: string; plan: "Gratis" | "Pro" }[] = [
  { titulo: "Responde antes de que pagues", texto: "Escribes el precio y te dice si alcanza, si tendrías que tocar tu ahorro o cuánto te falta.", plan: "Gratis" },
  { titulo: "Anotas un gasto en segundos", texto: "Pones el monto y listo. La categoría y la nota son opcionales.", plan: "Gratis" },
  { titulo: "Ves en qué se fue el mes", texto: "Un calendario y un resumen por categoría, sin armar hojas de cálculo.", plan: "Gratis" },
  { titulo: "Recuerda tus gastos fijos", texto: "Arriendo, internet, luz: los descuenta aunque todavía no los hayas pagado.", plan: "Gratis" },
  { titulo: "Lleva deudas y cobros", texto: "Cuántas cuotas te faltan, qué se venció y quién te debe.", plan: "Pro" },
  { titulo: "Junta para varias cosas a la vez", texto: "El plan Gratis incluye una meta de ahorro. Con Pro creas todas las que quieras.", plan: "Pro" },
  { titulo: "Se lleva a Excel", texto: "Descarga tus movimientos cuando quieras revisarlos por tu cuenta.", plan: "Pro" },
];

const EJEMPLO = desglosar({
  ingresos: 60000, sueldo: 60000, gastado: 17700, pendientes: { delMes: 6500, vencidos: 0 },
  metaAhorro: 5000, ahorradoEsteMes: 0, ahorroTotal: 0,
});

const datosEstructurados = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: preguntas.map(({ p, r }) => ({ "@type": "Question", name: p, acceptedAnswer: { "@type": "Answer", text: r } })),
}).replace(/</g, "\\u003c");

export default function Inicio() {
  return (
    <>
      <Visita />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: datosEstructurados }} />

      <header className="marco flex items-center justify-between gap-6 py-5">
        <p className="cifra text-xl">{sitio.nombre}</p>
        <nav aria-label="Principal" className="flex items-center gap-7">
          <a href="#funciones" className="hidden min-h-11 items-center text-suave hover:text-tinta md:inline-flex">Qué hace</a>
          <a href="#precios" className="hidden min-h-11 items-center text-suave hover:text-tinta md:inline-flex">Precios</a>
          <a href="#preguntas" className="hidden min-h-11 items-center text-suave hover:text-tinta md:inline-flex">Preguntas</a>
          <a href="#lista" className="inline-flex min-h-11 items-center rounded-xl bg-noche-3 px-4 font-semibold hover:bg-linea">Avísame</a>
        </nav>
      </header>

      <main id="contenido">
        <div className="marco grid items-center gap-10 pb-16 pt-8 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pb-24 lg:pt-12">
          <div>
            <h1 className="text-5xl sm:text-6xl lg:text-7xl">Antes de comprar, mira si <span className="text-sol">te alcanza</span></h1>
            <p className="mt-6 max-w-[34ch] text-xl text-suave">
              Escribe el precio. La app descuenta tus gastos, los pagos que faltan y tu ahorro, y te dice si llegas a fin de mes.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <a href="#lista" className="boton">Avísame cuando salga</a>
              <p className="text-suave">Gratis para empezar.</p>
            </div>
          </div>
          <Calculadora />
        </div>

        <section aria-labelledby="t-saldo" className="sobre-claro bg-sol py-16 text-noche lg:py-24">
          <div className="marco grid items-center gap-10 lg:grid-cols-2 lg:gap-20">
            <div>
              <h2 id="t-saldo" className="text-4xl sm:text-5xl">Tu saldo no es lo que puedes gastar</h2>
              <p className="mt-5 max-w-[46ch] text-lg">
                En este ejemplo la cuenta muestra {dinero(EJEMPLO.base - EJEMPLO.gastado)}. Pero de ahí todavía salen el internet,
                la cuota del celular y lo que querías guardar.
              </p>
              <p className="mt-4 max-w-[46ch] text-lg font-semibold">Para gastar sin quedarte corto tienes {dinero(EJEMPLO.libre)}.</p>
            </div>
            <dl className="rounded-3xl bg-noche p-6 text-lg text-tinta sm:p-8">
              {[
                ["Te entra al mes", dinero(EJEMPLO.base)],
                ["Ya gastaste", dinero(-EJEMPLO.gastado)],
                ["Te falta pagar", dinero(-EJEMPLO.porPagar)],
                ["Quieres ahorrar", dinero(-EJEMPLO.ahorro)],
              ].map(([nombre, valor]) => (
                <div key={nombre} className="flex items-baseline justify-between gap-4 border-b border-linea py-3">
                  <dt className="text-suave">{nombre}</dt>
                  <dd className="cifra text-xl">{valor}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-4 pt-5">
                <dt className="font-semibold">Dinero libre</dt>
                <dd className="cifra text-4xl text-turquesa sm:text-5xl">{dinero(EJEMPLO.libre)}</dd>
              </div>
            </dl>
          </div>
        </section>

        <section id="funciones" aria-labelledby="t-funciones" className="marco grid gap-10 py-16 lg:grid-cols-[1fr_1.7fr] lg:gap-20 lg:py-24">
          <div>
            <h2 id="t-funciones" className="text-4xl sm:text-5xl">Qué hará por ti</h2>
            <p className="mt-5 max-w-[36ch] text-lg text-suave">La app está en construcción. Esto es lo que incluirá cuando salga.</p>
          </div>
          <ul>
            {FUNCIONES.map((f) => (
              <li key={f.titulo} className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 border-t border-linea py-5">
                <h3 className="text-xl">{f.titulo}</h3>
                <span className={`cifra text-sm ${f.plan === "Pro" ? "text-sol" : "text-turquesa"}`}>{f.plan}</span>
                <p className="max-w-[52ch] text-suave">{f.texto}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="precios" aria-labelledby="t-precios" className="bg-noche-2 py-16 lg:py-24">
          <div className="marco">
            <h2 id="t-precios" className="text-4xl sm:text-5xl">Empieza gratis</h2>
            <p className="mt-5 max-w-[56ch] text-lg text-suave">
              Al registrarte tendrás {sitio.diasDePrueba} días de Pro sin poner tarjeta. Después eliges si sigues o te quedas en Gratis.
            </p>
            <div className="mt-10 grid gap-5 lg:grid-cols-[1fr_1.4fr]">
              <article className="flex flex-col rounded-3xl bg-noche p-6 sm:p-8">
                <h3 className="text-2xl">Gratis</h3>
                <p className="cifra mt-4 text-5xl">$0</p>
                <ul className="mt-6 space-y-2.5">
                  {["Registrar gastos y gastos fijos", "¿Me alcanza?, sin límite", "Resumen del mes", "1 meta de ahorro", "Celular y computadora"].map((t) => <li key={t}>{t}</li>)}
                </ul>
              </article>
              <article className="sobre-claro rounded-3xl bg-sol p-6 text-noche sm:p-8">
                <h3 className="text-2xl">Pro</h3>
                <div className="mt-4 flex flex-wrap items-end gap-x-10 gap-y-4">
                  <p>
                    <span className="cifra text-6xl">{dinero(precios.anual)}</span> <span className="text-lg">al año</span>
                    <span className="mt-1 block font-semibold">Ahorras {ahorroAnual}% frente al pago mensual</span>
                  </p>
                  <p><span className="cifra text-3xl">{dinero(precios.mensual)}</span> al mes, si prefieres</p>
                </div>
                <ul className="mt-6 space-y-2.5">
                  {["Todo lo del plan Gratis", "Metas de ahorro ilimitadas", "Deudas y cobros", "Exportar a Excel"].map((t) => <li key={t}>{t}</li>)}
                </ul>
              </article>
            </div>
            <p className="mt-5 text-suave">Precios previstos para el lanzamiento, en dólares. Todavía no se cobra nada.</p>
          </div>
        </section>

        <section id="preguntas" aria-labelledby="t-preguntas" className="marco grid gap-10 py-16 lg:grid-cols-[1fr_1.7fr] lg:gap-20 lg:py-24">
          <h2 id="t-preguntas" className="text-4xl sm:text-5xl">Preguntas frecuentes</h2>
          <div className="border-b border-linea">
            {preguntas.map(({ p, r }) => (
              <details key={p} className="group border-t border-linea">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                  {p}
                  <span aria-hidden="true" className="cifra text-2xl text-sol transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="max-w-[62ch] pb-6 text-suave">{r}</p>
              </details>
            ))}
          </div>
        </section>

        <section id="lista" aria-labelledby="t-lista" className="bg-azul py-16 lg:py-24">
          <div className="marco grid gap-8 lg:grid-cols-2 lg:gap-20">
            <div>
              <h2 id="t-lista" className="text-4xl sm:text-5xl">Te avisamos cuando salga</h2>
              <p className="mt-5 max-w-[40ch] text-lg">Usaremos tu correo solo para eso. Puedes pedir que lo borremos cuando quieras.</p>
            </div>
            <ListaEspera />
          </div>
        </section>
      </main>
      <Pie />
    </>
  );
}
