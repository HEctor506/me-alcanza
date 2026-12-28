import { ImageResponse } from "next/og";

export const alt = "¿Me alcanza? Antes de comprar, mira si te alcanza";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Imagen() {
  const parte = (flexGrow: number, background: string) => <div style={{ flexGrow, flexBasis: 0, height: 84, background }} />;
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#0b1433", color: "#f3f5ff" }}>
      <div style={{ fontSize: 40, color: "#b4bce0" }}>¿Me alcanza?</div>
      <div style={{ display: "flex", flexDirection: "column", fontSize: 104, lineHeight: 1.05, letterSpacing: -3 }}>
        <div>Antes de comprar,</div>
        <div style={{ display: "flex" }}>mira si&nbsp;<span style={{ color: "#f7e463" }}>te alcanza</span></div>
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        {parte(177, "#e8452c")}{parte(65, "#ff8a75")}{parte(50, "#8b9bff")}{parte(45, "#f7e463")}{parte(263, "#4fc1c6")}
      </div>
    </div>, size);
}
