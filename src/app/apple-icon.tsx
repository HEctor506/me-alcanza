import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function Icono() {
  const bloque = (width: number, background: string) => <div style={{ width, height: 46, borderRadius: 8, background }} />;
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, background: "#0b1433" }}>
      {bloque(42, "#e8452c")}{bloque(26, "#8b9bff")}
      <div style={{ width: 11, height: 100, borderRadius: 6, background: "#f7e463" }} />
      {bloque(38, "#4fc1c6")}
    </div>, size);
}
