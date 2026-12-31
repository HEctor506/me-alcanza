/** El logo (la barra del mes) para ImageResponse. `escala` 1 = 180 px. `margen` deja espacio para iconos "maskable". */
export function LogoImagen({ escala = 1, margen = 0 }: { escala?: number; margen?: number }) {
  const e = escala * (1 - margen);
  const bloque = (width: number, background: string) => <div style={{ width: width * e, height: 46 * e, borderRadius: 8 * e, background }} />;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 * e, background: "#0b1433" }}>
      {bloque(42, "#e8452c")}{bloque(26, "#8b9bff")}
      <div style={{ width: 11 * e, height: 100 * e, borderRadius: 6 * e, background: "#f7e463" }} />
      {bloque(38, "#4fc1c6")}
    </div>
  );
}
