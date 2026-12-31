import type { MetadataRoute } from "next";
import { sitio } from "@/config/sitio";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: sitio.nombre, short_name: sitio.nombre, description: sitio.descripcion, lang: "es-EC",
    start_url: "/panel", display: "standalone", background_color: "#0b1433", theme_color: "#0b1433",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/iconos/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/iconos/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/iconos/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
