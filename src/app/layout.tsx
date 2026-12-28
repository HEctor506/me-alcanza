import type { Metadata, Viewport } from "next";
import { Red_Hat_Display, Red_Hat_Text } from "next/font/google";
import { indexable, sitio, urlSitio } from "@/config/sitio";
import "./globals.css";

const titulo = Red_Hat_Display({ subsets: ["latin"], variable: "--fuente-titulo", display: "swap" });
const texto = Red_Hat_Text({ subsets: ["latin"], variable: "--fuente-texto", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(urlSitio),
  title: { default: `${sitio.nombre} · Mira si te alcanza antes de comprar`, template: `%s · ${sitio.nombre}` },
  description: sitio.descripcion,
  applicationName: sitio.nombre,
  alternates: { canonical: "/" },
  robots: indexable ? undefined : { index: false, follow: false },
  openGraph: { type: "website", locale: "es_EC", siteName: sitio.nombre, title: "Antes de comprar, mira si te alcanza", description: sitio.descripcion, url: "/" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0b1433", colorScheme: "dark" };

export default function Raiz({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-EC" className={`${titulo.variable} ${texto.variable}`} data-scroll-behavior="smooth">
      <body>
        <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-10 focus:bg-sol focus:px-4 focus:py-3 focus:font-semibold focus:text-noche">
          Saltar al contenido
        </a>
        {children}
      </body>
    </html>
  );
}
