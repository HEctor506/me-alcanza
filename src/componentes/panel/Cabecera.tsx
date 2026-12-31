"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cerrarSesion } from "@/lib/servidor/acciones-acceso";
import type { Vista } from "./Panel";

export type Cuenta = { nombre: string | null; correo: string | null; plan: string; admin: boolean };

const ESTADO: Record<Vista, string> = {
  Inicio: "Escribe el monto y listo: se guarda con el día y la hora exactos.",
  Tabla: "Todos los movimientos del mes.",
  Ahorros: "Tus metas y lo que llevas guardado.",
};

/** Reloj como el de la referencia. Se pinta después de cargar para no chocar con la hora del servidor. */
const cadaSegundo = (avisar: () => void) => { const t = setInterval(avisar, 1000); return () => clearInterval(t); };
function Reloj() {
  const segundo = useSyncExternalStore(cadaSegundo, () => Math.floor(Date.now() / 1000), () => 0);
  const ahora = segundo ? new Date(segundo * 1000) : null;
  return (
    <div className="clock" aria-live="off">
      <b>{ahora ? ahora.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "--:--:--"}</b>
      <span>{ahora?.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
    </div>
  );
}

/** Círculo con la inicial y el menú de la cuenta (del boceto). */
function MenuCuenta({ cuenta }: { cuenta: Cuenta }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false); };
    addEventListener("click", fuera);
    addEventListener("keydown", esc);
    return () => { removeEventListener("click", fuera); removeEventListener("keydown", esc); };
  }, [abierto]);
  const inicial = (cuenta.nombre || cuenta.correo || "?").trim().charAt(0).toUpperCase();
  return (
    <div ref={caja}>
      <button id="av" type="button" aria-label="Tu cuenta" aria-expanded={abierto} aria-controls="menu" onClick={() => setAbierto(!abierto)}>{inicial}</button>
      <div id="menu" hidden={!abierto}>
        <p><b>{cuenta.nombre || "Tu cuenta"}</b>{cuenta.correo && <><br /><span>{cuenta.correo}</span></>}</p>
        <p>Plan: {cuenta.plan}</p>
        <Link href="/cuenta">Mi cuenta</Link>
        {cuenta.admin && <Link href="/admin">Admin</Link>}
        <form action={cerrarSesion}><button className="salir">Cerrar sesión</button></form>
        <Link href="/cuenta#t-eliminar" className="link">Eliminar cuenta</Link>
      </div>
    </div>
  );
}

export function Cabecera({ vista, intro, cuenta }: { vista: Vista; intro: boolean; cuenta: Cuenta }) {
  const nav = (v: Vista, href: string, texto: string) => <a href={href} aria-current={vista === v ? "page" : undefined}>{texto}</a>;
  return (
    <header className="wrap">
      <div className="top">
        <div>
          <h1>¿Me alcanza?</h1>
          <p id="estado">{intro ? "Escribe el monto y listo." : ESTADO[vista]}</p>
        </div>
        {!intro && <Reloj />}
      </div>
      <MenuCuenta cuenta={cuenta} />
      {!intro && (
        <nav className="vnav" aria-label="Vistas">
          {nav("Inicio", "#inicio", "Dinero")}{nav("Tabla", "#tabla", "Tabla")}{nav("Ahorros", "#ahorros", "Ahorros")}
        </nav>
      )}
    </header>
  );
}
