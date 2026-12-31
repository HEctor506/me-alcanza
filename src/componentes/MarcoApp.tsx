"use client";
import { usePathname } from "next/navigation";

/** El panel trae su propia cabecera (igual a la referencia); las demás páginas de la cuenta usan la común. */
export function MarcoApp({ cabecera, children }: { cabecera: React.ReactNode; children: React.ReactNode }) {
  if (usePathname().startsWith("/panel")) return <>{children}</>;
  return (
    <>
      {cabecera}
      <main id="contenido" className="marco pb-16 pt-4">{children}</main>
    </>
  );
}
