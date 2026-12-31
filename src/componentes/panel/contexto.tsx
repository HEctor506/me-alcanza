"use client";
import { createContext, useContext } from "react";
import type { Centavos } from "@/lib/dinero";
import type { Datos } from "@/lib/panel";
import type { Resultado } from "@/lib/servidor/acciones-panel";

export type Deshacer = (() => void) | null;
export type Contexto = {
  datos: Datos;
  hoy: string;
  pro: boolean;
  demo: boolean;
  /** Mes que se está viendo (AAAA-MM) y cambiarlo. */
  ver: string;
  setVer: (mes: string) => void;
  /** Guarda en la base. Devuelve null si son datos de ejemplo (no se guardan). */
  enviar: (op: string, campos?: Record<string, string | number | undefined | null>) => Promise<Resultado | null>;
  toast: (mensaje: string, deshacer?: Deshacer) => void;
  confirmar: (mensaje: string, si: () => void) => void;
  /** Dinero en la moneda elegida. */
  fmt: (c: Centavos, signo?: boolean) => string;
};

export const Ctx = createContext<Contexto | null>(null);
export function usePanel(): Contexto {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePanel fuera del panel");
  return c;
}

/** Centavos como texto para enviar al servidor: 1250 → "12.50". */
export const aTexto = (c: Centavos) => (c / 100).toFixed(2);
/** Hora local "HH:MM". */
export const horaLocal = () => new Date().toTimeString().slice(0, 5);

/** Vuelve a poner algo borrado (botón «Deshacer»). */
export async function deshacerBorrado(enviar: Contexto["enviar"], toast: Contexto["toast"], tipo: string, dato: Record<string, unknown>) {
  const r = await enviar("restaurar", { tipo, dato: JSON.stringify(dato) });
  if (r?.error) toast(r.error);
}
