import { ImageResponse } from "next/og";
import { LogoImagen } from "@/componentes/Logo";

const TAMANOS = ["192", "512"];

export function generateStaticParams() {
  return TAMANOS.map((tam) => ({ tam }));
}

/** Iconos PNG para instalar la app en Android (manifest). Con margen para que no se corten en formas redondas. */
export async function GET(_: Request, { params }: { params: Promise<{ tam: string }> }) {
  const { tam } = await params;
  if (!TAMANOS.includes(tam)) return new Response("No existe", { status: 404 });
  const n = Number(tam);
  return new ImageResponse(<LogoImagen escala={n / 180} margen={0.2} />, { width: n, height: n });
}
