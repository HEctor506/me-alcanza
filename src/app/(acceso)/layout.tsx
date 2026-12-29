import type { Metadata } from "next";
import Link from "next/link";
import { Pie } from "@/componentes/Pie";
import { sitio } from "@/config/sitio";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function MarcoAcceso({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="marco py-5">
        <Link href="/" className="cifra inline-flex min-h-11 items-center text-xl">{sitio.nombre}</Link>
      </header>
      <main id="contenido" className="marco grid min-h-[70dvh] place-items-start justify-center pb-16 pt-4 sm:pt-10">
        <div className="w-full max-w-md">{children}</div>
      </main>
      <Pie />
    </>
  );
}
