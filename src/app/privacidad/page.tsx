import type { Metadata } from "next";
import Link from "next/link";
import { Pie } from "@/componentes/Pie";
import { sitio } from "@/config/sitio";

export const metadata: Metadata = {
  title: "Política de privacidad",
  description: "Qué datos guardamos en la lista de espera, para qué y cómo pedir que los borremos.",
  alternates: { canonical: "/privacidad" },
  robots: sitio.privacidad.revisadaPorAbogado ? undefined : { index: false },
};

const Correo = () => <a href={`mailto:${sitio.correo}`} className="font-semibold text-tinta underline underline-offset-4">{sitio.correo}</a>;

export default function Privacidad() {
  return (
    <>
      <header className="marco py-5"><Link href="/" className="cifra inline-flex min-h-11 items-center text-xl">{sitio.nombre}</Link></header>
      <main id="contenido" className="marco pb-16 pt-8">
        <div className="max-w-[68ch] space-y-4 text-lg text-suave [&_h2]:pt-8 [&_h2]:text-2xl [&_h2]:text-tinta [&_li]:mt-2 [&_strong]:text-tinta [&_ul]:list-disc [&_ul]:pl-5">
          <h1 className="text-4xl text-tinta sm:text-5xl">Política de privacidad</h1>
          <p>Versión del {sitio.privacidad.fecha}.</p>
          {!sitio.privacidad.revisadaPorAbogado && (
            <p className="rounded-xl border border-sol p-4 text-tinta"><strong className="text-sol!">Borrador.</strong> Este texto todavía debe revisarlo un abogado.</p>
          )}
          <p>Cubre la página de lanzamiento y la lista de espera. Cuando salga la app se ampliará y te pediremos aceptar la nueva versión.</p>

          <h2>Quién responde por tus datos</h2>
          <p><strong>{sitio.responsable ?? "[Pendiente: nombre completo del responsable]"}</strong>, desde Ecuador. Contacto: <Correo />.</p>

          <h2>Qué guardamos</h2>
          <ul>
            <li><strong>Lista de espera:</strong> tu correo, la fecha, la versión de esta política que aceptaste y el enlace de campaña por el que llegaste, si lo hay (por ejemplo, “tiktok”).</li>
            <li><strong>Conteo de visitas:</strong> cuántas veces se abre la página y se usa la prueba. Sin cookies, sin tu IP y sin vincularlo a tu correo. Si tu navegador pide no ser rastreado, no te contamos.</li>
            <li><strong>Protección contra abusos:</strong> un código derivado de tu IP, que no permite leerla directamente. Vence a las 24 horas y se borra con la siguiente actividad del sitio.</li>
          </ul>
          <p>Los montos que escribes en la prueba se calculan en tu dispositivo. No los recibimos.</p>

          <h2>Para qué y con qué permiso</h2>
          <p>Usamos tu correo solo para avisarte del lanzamiento, con el consentimiento que das al marcar la casilla. Puedes retirarlo cuando quieras. No vendemos tus datos ni los usamos para publicidad de terceros.</p>

          <h2>Quién nos ayuda a guardarlos</h2>
          <p>Usaremos <strong>Supabase</strong> como base de datos y <strong>Netlify</strong> para publicar la página. Netlify recibe tu IP al mostrarte el sitio. Sus servidores pueden estar fuera de Ecuador, por lo que tus datos se transferirían al exterior con las garantías que exige la ley ecuatoriana.</p>

          <h2>Cuánto tiempo</h2>
          <p>Guardamos tu correo hasta 6 meses después de avisarte del lanzamiento, o hasta que pidas borrarlo, lo que ocurra primero.</p>

          <h2>Tus derechos</h2>
          <p>Puedes pedir acceso, corrección, eliminación, oposición o una copia de tus datos escribiendo a <Correo /> desde el correo registrado. Es gratis y respondemos en un máximo de 15 días. También puedes acudir a la Superintendencia de Protección de Datos Personales del Ecuador.</p>

          <h2>Menores de edad</h2>
          <p>La lista de espera es para personas de 18 años o más. Si un menor se registró, escríbenos y borraremos sus datos.</p>
        </div>
      </main>
      <Pie />
    </>
  );
}
