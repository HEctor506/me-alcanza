import type { Metadata } from "next";
import Link from "next/link";
import { MarcoApp } from "@/componentes/MarcoApp";
import { sitio } from "@/config/sitio";
import { cuentaActual, usuarioActual } from "@/lib/servidor/sesion";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const enlace = "inline-flex min-h-11 items-center rounded-xl px-3 text-suave hover:text-tinta";

export default async function DisenoApp({ children }: { children: React.ReactNode }) {
  // Cada página vuelve a exigir la sesión; aquí solo se decide si mostrar el enlace de administración.
  const admin = (await usuarioActual()) ? (await cuentaActual().catch(() => null))?.rol === "admin" : false;
  return (
    <MarcoApp cabecera={
      <header className="marco flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-5">
        <Link href="/panel" className="cifra inline-flex min-h-11 items-center text-xl">{sitio.nombre}</Link>
        <nav aria-label="Cuenta" className="flex items-center gap-1">
          <Link href="/panel" className={enlace}>Panel</Link>
          {admin && <Link href="/admin" className={enlace}>Admin</Link>}
          <Link href="/cuenta" className="inline-flex min-h-11 items-center rounded-xl bg-noche-3 px-4 font-semibold hover:bg-linea">Mi cuenta</Link>
        </nav>
      </header>
    }>{children}</MarcoApp>
  );
}
