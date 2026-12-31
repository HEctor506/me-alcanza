import { ImageResponse } from "next/og";
import { LogoImagen } from "@/componentes/Logo";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function Icono() {
  return new ImageResponse(<LogoImagen />, size);
}
