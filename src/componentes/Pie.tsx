import Link from "next/link";
import { sitio } from "@/config/sitio";

export function Pie() {
  return (
    <footer className="marco flex flex-col gap-4 py-10 text-suave sm:flex-row sm:items-center sm:justify-between">
      <p>{sitio.nombre} organiza tus cuentas. No es asesoría financiera.</p>
      <nav aria-label="Pie de página" className="flex flex-wrap gap-x-6">
        <Link href="/privacidad" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-tinta">Privacidad</Link>
        <a href={`mailto:${sitio.correo}`} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-tinta">{sitio.correo}</a>
      </nav>
    </footer>
  );
}
