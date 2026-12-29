import type { Metadata } from "next";
import Link from "next/link";
import { sitio } from "@/config/sitio";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function MarcoApp({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="marco flex items-center justify-between gap-6 py-5">
        <Link href="/panel" className="cifra inline-flex min-h-11 items-center text-xl">{sitio.nombre}</Link>
        <nav aria-label="Cuenta" className="flex items-center gap-2">
          <Link href="/panel" className="inline-flex min-h-11 items-center rounded-xl px-3 text-suave hover:text-tinta">Panel</Link>
          <Link href="/cuenta" className="inline-flex min-h-11 items-center rounded-xl bg-noche-3 px-4 font-semibold hover:bg-linea">Mi cuenta</Link>
        </nav>
      </header>
      <main id="contenido" className="marco pb-16 pt-4">{children}</main>
    </>
  );
}
