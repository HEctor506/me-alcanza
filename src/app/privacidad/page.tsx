import type { Metadata } from "next";
import Link from "next/link";
import { Pie } from "@/componentes/Pie";
import { sitio } from "@/config/sitio";

export const metadata: Metadata = {
  title: "Política de privacidad",
  description: "Qué datos guardamos de tu cuenta y de la lista de espera, para qué y cómo pedir que los borremos.",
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
          <p>Cubre la página de lanzamiento, la lista de espera y las cuentas de la app.</p>

          <h2>Quién responde por tus datos</h2>
          <p><strong>{sitio.responsable ?? "[Pendiente: nombre completo del responsable]"}</strong>, desde Ecuador. Contacto: <Correo />.</p>

          <h2>Qué guardamos</h2>
          <ul>
            <li><strong>Tu cuenta:</strong> tu correo, tu nombre si nos lo das, tu contraseña guardada de forma que nadie puede leerla, la fecha de registro, la versión de esta política que aceptaste y que declaraste tener 18 años o más.</li>
            <li><strong>Si entras con Google:</strong> Google nos envía tu nombre, tu correo y el enlace a tu foto de perfil. No usamos la foto. Nunca recibimos tu contraseña de Google.</li>
            <li><strong>Tu dinero:</strong> lo que tú anotas: ingresos, gastos, notas, gastos fijos, deudas en cuotas, sueldo, metas y ahorros. Solo tú puedes verlo en la app; quien administra la app ve tu correo, tu plan y fechas, pero no tus montos ni tus notas. No nos conectamos a tu banco.</li>
            <li><strong>Quién te debe:</strong> si usas «Te deben», el nombre que escribas de esa persona, el monto y tu nota. Escribe solo lo necesario para reconocerla (por ejemplo, su nombre de pila). Nunca le escribimos ni la contactamos.</li>
            <li><strong>Sesión:</strong> cookies necesarias para mantenerte dentro de tu cuenta. No usamos cookies de publicidad ni de analítica.</li>
            <li><strong>Lista de espera:</strong> tu correo, la fecha, la versión de esta política que aceptaste y el enlace de campaña por el que llegaste, si lo hay (por ejemplo, “tiktok”).</li>
            <li><strong>Conteo de visitas:</strong> cuántas veces se abre la página y se usa la prueba. Sin cookies, sin tu IP y sin vincularlo a tu correo. Si tu navegador pide no ser rastreado, no te contamos.</li>
            <li><strong>Protección contra abusos:</strong> un código derivado de tu IP, que no permite leerla directamente. Vence a las 24 horas y se borra con la siguiente actividad del sitio.</li>
          </ul>
          <p>Los montos que escribes en la prueba se calculan en tu dispositivo. No los recibimos.</p>

          <h2>Para qué y con qué permiso</h2>
          <p>Los datos de tu cuenta sirven para darte acceso, recuperar tu contraseña y aplicar tu plan, porque es el servicio que pides al registrarte. El correo de la lista de espera lo usamos solo para avisarte del lanzamiento, con el consentimiento que das al marcar la casilla, y puedes retirarlo cuando quieras. No vendemos tus datos ni los usamos para publicidad de terceros.</p>

          <h2>Quién nos ayuda a guardarlos</h2>
          <p><strong>Supabase</strong> guarda la base de datos y gestiona el inicio de sesión, y envía los correos para confirmar tu cuenta o cambiar tu contraseña. <strong>Netlify</strong> publica la página y recibe tu IP al mostrarte el sitio. <strong>Google</strong> interviene solo si eliges entrar con Google. Sus servidores pueden estar fuera de Ecuador, por lo que tus datos se transferirían al exterior con las garantías que exige la ley ecuatoriana.</p>

          <h2>Cuánto tiempo</h2>
          <p>Tu cuenta se guarda hasta que la elimines. Puedes hacerlo desde <strong>Mi cuenta → Eliminar cuenta</strong>: se borra de inmediato junto con todo lo que guardaste. El correo de la lista de espera lo guardamos hasta 6 meses después de avisarte del lanzamiento, o hasta que pidas borrarlo, lo que ocurra primero.</p>

          <h2>Tus derechos</h2>
          <p>Con el plan Pro puedes descargar tus datos en Excel desde el panel. También puedes pedir acceso, corrección, eliminación, oposición o una copia de tus datos escribiendo a <Correo /> desde el correo registrado. Es gratis y respondemos en un máximo de 15 días. También puedes acudir a la Superintendencia de Protección de Datos Personales del Ecuador.</p>

          <h2>Menores de edad</h2>
          <p>La app y la lista de espera son para personas de 18 años o más. Si un menor se registró, escríbenos y borraremos sus datos.</p>
        </div>
      </main>
      <Pie />
    </>
  );
}
