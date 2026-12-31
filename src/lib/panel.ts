/**
 * Lógica del panel, igual a Referencia/app-me-alcanza.html pero con centavos enteros y fechas "AAAA-MM-DD".
 * "¿Me alcanza?" usa el módulo único de cálculo (lib/calculo), con sus tres correcciones de la fase 1.
 */
import { diasRestantes, indiceMes } from "@/lib/calculo/fechas";
import { desglosar, meAlcanza, type Mes, type Respuesta } from "@/lib/calculo/me-alcanza";
import { pagosPendientes, type Compromiso } from "@/lib/calculo/pendientes";
import type { Centavos } from "@/lib/dinero";

export const CATEGORIAS = {
  gasto: ["Transferencia", "Servicios", "Supermercado", "Comida", "Transporte", "Vivienda", "Salud", "Suscripciones", "Entretenimiento", "Educación", "Compras", "Deudas", "Otros"],
  ingreso: ["Sueldo", "Freelance", "Ventas", "Transferencia recibida", "Reembolso", "Otros"],
} as const;
/** Categoría cuando no se elige ninguna. */
export const SIN_CATEGORIA = { gasto: "Pago general", ingreso: "Ingreso" } as const;
export const RAPIDOS = [5, 10, 20, 50, 100];
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const MONEDAS = [
  ["USD", "Dólar (US$)"], ["CRC", "Colón (₡)"], ["MXN", "Peso mexicano"], ["COP", "Peso colombiano"], ["EUR", "Euro (€)"],
  ["GTQ", "Quetzal"], ["PEN", "Sol"], ["ARS", "Peso argentino"], ["CLP", "Peso chileno"], ["DOP", "Peso dominicano"],
] as const;
export type Moneda = (typeof MONEDAS)[number][0];
/** Ahorro mínimo al mes cuando no se puso ninguno (la referencia usa 50). */
export const MINIMO_POR_DEFECTO: Centavos = 5000;

export type Movimiento = {
  id: string; tipo: "gasto" | "ingreso"; monto: Centavos; categoria: string; nota: string; fecha: string; hora: string;
  fijo_id: string | null; deuda_id: string | null; cobro_id: string | null;
};
export type Fijo = { id: string; nombre: string; monto: Centavos; dia: number; desde: string; categoria: string };
export type Deuda = { id: string; nombre: string; tipo: "cuotas" | "fija"; cuota: Centavos; cuotas: number; pagadas_antes: number; dia: number; desde: string };
export type Cobro = { id: string; persona: string; monto: Centavos; nota: string; fecha: string; cobrado_en: string | null };
export type Meta = { id: string; nombre: string; objetivo: Centavos; nota: string };
export type Aporte = { id: string; meta_id: string | null; monto: Centavos; nota: string; fecha: string; hora: string };
export type Datos = {
  sueldo: Centavos; meta_ahorro: Centavos; ahorro_ideal: Centavos; moneda: Moneda; listo: boolean;
  movimientos: Movimiento[]; fijos: Fijo[]; deudas: Deuda[]; cobros: Cobro[]; metas: Meta[]; aportes: Aporte[];
};

const suma = (l: { monto: number }[]) => l.reduce((a, x) => a + x.monto, 0);
const dos = (n: number) => String(n).padStart(2, "0");

// ---------- Fechas ----------

export const mesDe = (fecha: string) => fecha.slice(0, 7);
export const moverMes = (mes: string, n: number) => {
  const i = indiceMes(mes) + n;
  return `${Math.floor(i / 12)}-${dos((i % 12) + 1)}`;
};
export const diasDelMes = (mes: string) => new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).getUTCDate();
/** El día de pago en ese mes: el 31 cae el último día en meses cortos. */
export const diaEnMes = (dia: number, mes: string) => Math.min(dia || 1, diasDelMes(mes));
export const fechaEnMes = (dia: number, mes: string) => `${mes}-${dos(diaEnMes(dia, mes))}`;
const utc = (fecha: string) => new Date(`${fecha}T12:00:00Z`);
const fechaLarga = new Intl.DateTimeFormat("es", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const fechaLargaAnio = new Intl.DateTimeFormat("es", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const diaMes = new Intl.DateTimeFormat("es", { day: "numeric", month: "long", timeZone: "UTC" });
const diaMesCorto = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const diaSemanaCorto = new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
/** "jueves, 31 de diciembre" */
export const textoDia = (fecha: string) => fechaLarga.format(utc(fecha));
export const textoDiaAnio = (fecha: string) => fechaLargaAnio.format(utc(fecha));
/** "31 de diciembre" */
export const textoDiaMes = (fecha: string) => diaMes.format(utc(fecha));
export const textoDiaCorto = (fecha: string) => diaMesCorto.format(utc(fecha));
export const textoDiaTabla = (fecha: string) => diaSemanaCorto.format(utc(fecha));
export const nombreMes = (mes: string) => `${MESES[+mes.slice(5, 7) - 1]} ${mes.slice(0, 4)}`;
export const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// ---------- Dinero según la moneda ----------

const SIN_DECIMALES = new Set(["CRC", "CLP", "COP"]);
const formatos = new Map<string, Intl.NumberFormat>();
function formato(moneda: string, decimales: number) {
  const k = `${moneda}${decimales}`;
  let f = formatos.get(k);
  if (!f) {
    f = new Intl.NumberFormat("es-EC", { style: "currency", currency: moneda, currencyDisplay: "narrowSymbol", useGrouping: "always", minimumFractionDigits: decimales, maximumFractionDigits: decimales });
    formatos.set(k, f);
  }
  return f;
}
/** "$1.250,50" (como la referencia); con `signo`, los negativos llevan "−". */
export function plata(centavos: Centavos, moneda: string = "USD", signo = false): string {
  const abs = Math.abs(Math.round(centavos));
  const decimales = SIN_DECIMALES.has(moneda) || abs % 100 === 0 ? 0 : 2;
  return (signo && centavos < 0 ? "−" : "") + formato(moneda, decimales).format(abs / 100);
}
/** Para el calendario: 1500 → "1500", 12000 → "12k", 2500000 → "2.5M". */
export function corto(centavos: Centavos): string {
  const a = Math.abs(centavos) / 100;
  if (a >= 1e6) return (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(".0", "") + "M";
  if (a >= 1e3) return Math.round(a / 1e3) + "k";
  return String(Math.round(a));
}
export function simbolo(moneda: string): string {
  return formato(moneda, 0).formatToParts(0).find((p) => p.type === "currency")?.value ?? "$";
}
/** Para escribir en un campo: 150050 → "1500,5". */
export const paraCampo = (c: Centavos) => (c ? (c / 100).toLocaleString("es", { maximumFractionDigits: 2, useGrouping: false }) : "");

// ---------- Movimientos del mes ----------

export const delMes = (d: Datos, mes: string) => d.movimientos.filter((m) => m.fecha.startsWith(mes));
export function totales(l: Movimiento[]) {
  return { i: suma(l.filter((m) => m.tipo === "ingreso")), g: suma(l.filter((m) => m.tipo === "gasto")) };
}
/** Movimientos de más nuevo a más viejo (fecha y hora). */
export const ordenar = (l: Movimiento[]) => [...l].sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora));

/** Gasto e ingreso por día del mes, para el calendario. */
export function porDia(d: Datos, mes: string): Map<number, { g: Centavos; i: Centavos }> {
  const r = new Map<number, { g: Centavos; i: Centavos }>();
  for (const m of delMes(d, mes)) {
    const k = +m.fecha.slice(8);
    const v = r.get(k) ?? { g: 0, i: 0 };
    v[m.tipo === "gasto" ? "g" : "i"] += m.monto;
    r.set(k, v);
  }
  return r;
}

/** Resumen del mes visto: entró, salió, balance, promedio por día y cuánto del ingreso ya se usó. */
export function resumenMes(d: Datos, mes: string, hoy: string) {
  const { i, g } = totales(delMes(d, mes));
  const actual = mesDe(hoy);
  const dias = mes === actual ? +hoy.slice(8) : diasDelMes(mes);
  const base = Math.max(i, d.sueldo);
  const pct = base ? (g / base) * 100 : 0;
  return { i, g, balance: i - g, promedio: mes > actual ? 0 : Math.round(g / dias), base, pct, deSueldo: i < d.sueldo };
}

export function porCategoria(d: Datos, mes: string): [string, Centavos][] {
  const r = new Map<string, Centavos>();
  for (const m of delMes(d, mes)) if (m.tipo === "gasto") r.set(m.categoria, (r.get(m.categoria) ?? 0) + m.monto);
  return [...r].sort((a, b) => b[1] - a[1]);
}

// ---------- Gastos fijos y deudas ----------

/** Cuenta desde el mes en que se anotó. */
export const vigente = (x: { desde: string }, mes: string) => mesDe(x.desde) <= mes;
export const pagosDe = (d: Datos, campo: "fijo_id" | "deuda_id", id: string, mes?: string) =>
  d.movimientos.filter((m) => m[campo] === id && (!mes || m.fecha.startsWith(mes)));
export const cuotasPagadas = (d: Datos, x: Deuda) => x.pagadas_antes + pagosDe(d, "deuda_id", x.id).length;
/** Cuotas que quedan (0 para una deuda fija mensual, que no se termina). */
export const cuotasRestantes = (d: Datos, x: Deuda) => (x.tipo === "fija" ? 0 : Math.max(0, x.cuotas - cuotasPagadas(d, x)));
export const deudaSaldada = (d: Datos, x: Deuda) => x.tipo === "cuotas" && cuotasPagadas(d, x) >= x.cuotas;

/** ¿Hay que pagar esta deuda en ese mes? Las fijas, siempre; las de cuotas, mientras queden al empezar el mes. */
export function deudaEnMes(d: Datos, x: Deuda, mes: string): boolean {
  if (!vigente(x, mes)) return false;
  if (x.tipo === "fija") return true;
  const antes = x.pagadas_antes + d.movimientos.filter((m) => m.deuda_id === x.id && mesDe(m.fecha) < mes).length;
  return antes < x.cuotas;
}

export type Estado = { t: string; c: "" | "ok" | "bad" | "warn" };
export function estadoPago(dia: number, pagado: boolean, mes: string, hoy: string): Estado {
  const dv = diaEnMes(dia, mes);
  const actual = mesDe(hoy);
  if (pagado) return { t: "Pagado", c: "ok" };
  if (mes < actual) return { t: "No se pagó", c: "bad" };
  if (mes > actual) return { t: `Vence el día ${dv}`, c: "" };
  const r = dv - +hoy.slice(8);
  if (r < 0) return { t: `Vencido hace ${-r} día${r < -1 ? "s" : ""}`, c: "bad" };
  if (r === 0) return { t: "Vence hoy", c: "warn" };
  if (r <= 3) return { t: `Vence en ${r} día${r > 1 ? "s" : ""}`, c: "warn" };
  return { t: `Vence el día ${dv}`, c: "" };
}

/** Días del mes en que vence un gasto fijo o una cuota que todavía no se pagó ese mes. */
export function vencimientos(d: Datos, mes: string): Map<number, string[]> {
  const r = new Map<number, string[]>();
  const poner = (dia: number, nombre: string) => {
    const n = diaEnMes(dia, mes);
    r.set(n, [...(r.get(n) ?? []), nombre]);
  };
  for (const f of d.fijos) if (vigente(f, mes) && !pagosDe(d, "fijo_id", f.id, mes).length) poner(f.dia, f.nombre);
  for (const x of d.deudas) if (deudaEnMes(d, x, mes) && !pagosDe(d, "deuda_id", x.id, mes).length) poner(x.dia, x.nombre);
  return r;
}

/** Totales de «Compromisos y cuentas» para el mes visto. */
export function compromisosDelMes(d: Datos, mes: string) {
  let pendiente = 0;
  let pagado = 0;
  for (const f of d.fijos.filter((x) => vigente(x, mes))) {
    const p = pagosDe(d, "fijo_id", f.id, mes);
    if (p.length) pagado += suma(p); else pendiente += f.monto;
  }
  for (const x of d.deudas.filter((y) => deudaEnMes(d, y, mes))) {
    const p = pagosDe(d, "deuda_id", x.id, mes);
    if (p.length) pagado += suma(p); else pendiente += x.cuota;
  }
  return { pendiente, pagado, teDeben: suma(d.cobros.filter((c) => !c.cobrado_en)) };
}

/** Desde cuándo te deben: "hoy", "hace 1 día", "hace 5 días". */
export function hace(fecha: string, hoy: string): string {
  const dd = Math.round((utc(hoy).getTime() - utc(fecha).getTime()) / 864e5);
  return dd <= 0 ? "hoy" : dd === 1 ? "hace 1 día" : `hace ${dd} días`;
}

// ---------- ¿Me alcanza? ----------

/** Ahorro mínimo al mes: el que se puso o, si no hay, el de la referencia. */
export const ahorroMinimo = (d: Datos) => d.meta_ahorro || MINIMO_POR_DEFECTO;
export const ahorroIdeal = (d: Datos) => Math.max(ahorroMinimo(d), d.ahorro_ideal || 2 * MINIMO_POR_DEFECTO);

/** Gastos fijos y deudas como compromisos mensuales para el cálculo (las deudas fijas no tienen fin). */
export function compromisos(d: Datos): Compromiso[] {
  return [
    ...d.fijos.map((f) => ({ id: f.id, monto: f.monto, desde: f.desde })),
    ...d.deudas.map((x) => ({ id: x.id, monto: x.cuota, desde: x.desde, ...(x.tipo === "cuotas" ? { cuotas: { total: x.cuotas, pagadasAntes: x.pagadas_antes } } : {}) })),
  ];
}
const pagos = (d: Datos) => d.movimientos.flatMap((m) => {
  const id = m.fijo_id ?? m.deuda_id;
  return id ? [{ compromisoId: id, fecha: m.fecha }] : [];
});

/** Los números del mes de `hoy` para "¿Me alcanza?". Lo cobrado de "Me deben" es un ingreso más (como en la referencia). */
export function armarMes(d: Datos, hoy: string): Mes {
  const mes = mesDe(hoy);
  const { i, g } = totales(delMes(d, mes));
  return {
    ingresos: i,
    sueldo: d.sueldo,
    gastado: g,
    pendientes: pagosPendientes(compromisos(d), pagos(d), hoy),
    metaAhorro: ahorroMinimo(d),
    ahorradoEsteMes: ahorroDelMes(d, mes),
    ahorroTotal: Math.max(0, ahorroTotal(d)),
  };
}

export type Alcance = { color: "teal" | "yel" | "red"; titulo: string; texto: string };
/** La respuesta de la tarjeta «¿Me alcanza para…?» con las palabras de la referencia. */
export function alcanza(d: Datos, precio: Centavos, hoy: string): { r: Respuesta; alcance: Alcance; libre: Centavos } {
  const mes = armarMes(d, hoy);
  const r = meAlcanza(precio, mes, diasRestantes(hoy));
  const m = d.moneda;
  const junta = (meses: number | null) => (meses ? ` Guardando ${plata(mes.metaAhorro, m)} al mes, lo juntas en ${meses} mes${meses > 1 ? "es" : ""}.` : "");
  let alcance: Alcance;
  if (r.estado === "sin_datos") alcance = { color: "yel", titulo: "Me falta un dato", texto: "Registra un ingreso o pon tu sueldo en Ajustes." };
  else if (r.estado === "alcanza") alcance = { color: "teal", titulo: "Sí te alcanza", texto: `Te quedarían ${plata(r.queda, m)} libres, unos ${plata(r.porDia, m)} por día hasta fin de mes.` };
  else if (r.estado === "con_ahorro") alcance = { color: "yel", titulo: "Solo tocando tu ahorro", texto: `Te faltan ${plata(r.falta, m)} de plata libre.${junta(r.meses)}` };
  else alcance = { color: "red", titulo: "Todavía no", texto: `Te faltan ${plata(r.falta, m)}.${junta(r.meses)}` };
  return { r, alcance, libre: desglosar(mes).libre };
}

// ---------- Ahorros y metas ----------

export const neto = (l: { monto: number }[]) => suma(l);
export const ahorroTotal = (d: Datos) => neto(d.aportes);
/** Lo guardado "para todas las metas" (o para una meta que ya no existe). */
export const fondoGeneral = (d: Datos) => neto(d.aportes.filter((a) => !a.meta_id || !d.metas.some((m) => m.id === a.meta_id)));
export const deMeta = (d: Datos, id: string) => neto(d.aportes.filter((a) => a.meta_id === id));
export const ahorroDelMes = (d: Datos, mes: string) => neto(d.aportes.filter((a) => a.fecha.startsWith(mes)));
/** Lo que cuenta para una meta: lo general más lo suyo. */
export const acumuladoMeta = (d: Datos, id: string) => Math.max(0, fondoGeneral(d) + deMeta(d, id));

/** Cuánto ahorras al mes: el mínimo, el promedio de los 3 meses anteriores con ahorro o lo de este mes, lo mayor. */
export function ritmo(d: Datos, hoy: string): Centavos {
  const mes = mesDe(hoy);
  const v = [1, 2, 3].map((k) => ahorroDelMes(d, moverMes(mes, -k))).filter((x) => x > 0);
  const prom = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
  return Math.max(ahorroMinimo(d), Math.round(prom), ahorroDelMes(d, mes));
}

/** Meses seguidos cumpliendo el mínimo (cuenta este mes solo si ya se cumplió). */
export function racha(d: Datos, hoy: string): number {
  const min = ahorroMinimo(d);
  const mes = mesDe(hoy);
  let n = 0;
  for (let k = ahorroDelMes(d, mes) >= min ? 0 : 1; k < 120; k++) {
    if (ahorroDelMes(d, moverMes(mes, -k)) >= min) n++; else break;
  }
  return n;
}

export function animo(p: number, falta: Centavos, nombre: string, moneda: string): string {
  if (p >= 100) return `¡Meta cumplida! Ya tienes lo de ${nombre}. ¡Date el gusto!`;
  if (p >= 90) return `¡Ya casi! Solo te faltan ${plata(falta, moneda)}. ¡Ya casi es tuyo!`;
  if (p >= 75) return "La recta final.";
  if (p >= 50) return "Pasaste la mitad del camino. ¡Sigue así!";
  if (p >= 25) return "Buen avance, ya se nota el esfuerzo.";
  if (p > 0) return "Buen comienzo. Cada aporte te acerca.";
  return "Cada dólar cuenta: empieza hoy.";
}

/** Avance de una meta y cuándo llegas al ritmo actual. */
export function avanceMeta(d: Datos, m: Meta, hoy: string) {
  const acum = acumuladoMeta(d, m.id);
  const p = m.objetivo ? (acum / m.objetivo) * 100 : 0;
  const falta = Math.max(0, m.objetivo - acum);
  const r = ritmo(d, hoy);
  const meses = Math.ceil(falta / r);
  return { acum, p, falta, ok: p >= 100, ritmo: r, meses, llega: moverMes(mesDe(hoy), meses) };
}

/** Mensaje del ahorro del mes según el mínimo y el ideal. */
export function mensajeAhorro(d: Datos, hoy: string): string {
  const mes = ahorroDelMes(d, mesDe(hoy));
  const min = ahorroMinimo(d);
  const ide = ahorroIdeal(d);
  const fin = diasRestantes(hoy) - 1;
  const quedan = `Quedan ${fin} día${fin === 1 ? "" : "s"}`;
  const m = d.moneda;
  if (mes >= ide) return "¡Superaste tu ahorro ideal del mes! Eso es disciplina.";
  if (mes >= min) return `¡Cumpliste el mínimo! Con ${plata(ide - mes, m)} más llegas a tu ideal.`;
  if (mes > 0) return `Te faltan ${plata(min - mes, m)} para el mínimo del mes. ${quedan}.`;
  return `Aún no ahorras este mes. Con ${plata(min, m)} cumples el mínimo; ${quedan.toLowerCase()}.`;
}

/** En Gratis solo la meta más antigua se puede usar; las demás quedan en solo lectura. */
export const metaEditable = (d: Datos, metaId: string, pro: boolean) => pro || d.metas[0]?.id === metaId;

// ---------- Tabla del mes ----------

export type Fila = {
  fecha: string; hora: string; tipo: string; c: "" | "in" | "warn"; categoria: string; nota: string; monto: Centavos; signo: "" | "+" | "−"; id?: string;
};
export type FiltroTabla = "" | "gasto" | "ingreso" | "deuda" | "cxc";

export function filasTabla(d: Datos, mes: string, filtro: FiltroTabla): Fila[] {
  const mv = (m: Movimiento, tipo: string, c: Fila["c"], signo: Fila["signo"]): Fila =>
    ({ fecha: m.fecha, hora: m.hora, tipo, c, categoria: m.categoria, nota: m.nota, monto: m.monto, signo, id: m.id });
  const ms = delMes(d, mes);
  if (filtro === "deuda") {
    const r = ms.filter((m) => m.tipo === "gasto" && (m.deuda_id || m.categoria === "Deudas")).map((m) => mv(m, "Pagado", "", "−"));
    for (const x of d.deudas) {
      if (!deudaEnMes(d, x, mes) || pagosDe(d, "deuda_id", x.id, mes).length) continue;
      r.push({ fecha: fechaEnMes(x.dia, mes), hora: "", tipo: "Pendiente", c: "warn", nota: x.nombre, monto: x.cuota, signo: "",
        categoria: x.tipo === "cuotas" ? `Cuota ${Math.min(cuotasPagadas(d, x) + 1, x.cuotas)} de ${x.cuotas}` : "Deuda fija mensual" });
    }
    return r;
  }
  if (filtro === "cxc") {
    const r = ms.filter((m) => m.tipo === "ingreso" && (m.cobro_id || m.categoria === "Cobro de deuda")).map((m) => mv(m, "Cobrado", "in", "+"));
    for (const c of d.cobros.filter((x) => !x.cobrado_en))
      r.push({ fecha: c.fecha, hora: "", tipo: "Por cobrar", c: "warn", categoria: `Te debe ${c.persona}`, nota: c.nota, monto: c.monto, signo: "" });
    return r;
  }
  return ms.filter((m) => !filtro || m.tipo === filtro).map((m) => (m.tipo === "ingreso" ? mv(m, "Ingreso", "in", "+") : mv(m, "Pago", "", "−")));
}

export type Orden = { k: "fecha" | "tipo" | "categoria" | "monto"; d: 1 | -1 };
export function ordenarFilas(l: Fila[], o: Orden): Fila[] {
  const clave = (f: Fila) => (o.k === "fecha" ? f.fecha + f.hora : o.k === "monto" ? f.monto : f[o.k]);
  const reciente = (a: Fila, b: Fila) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora);
  return [...l].sort((a, b) => {
    const x = clave(a), y = clave(b);
    return (x > y ? 1 : x < y ? -1 : 0) * o.d || reciente(a, b);
  });
}

// ---------- Datos de ejemplo (no se guardan) ----------

export function datosDeEjemplo(hoy: string, hora: string): Datos {
  const mes = mesDe(hoy);
  const mov = (n: number, tipo: Movimiento["tipo"], monto: number, categoria: string, nota = ""): Movimiento =>
    ({ id: `ejemplo-${n}`, tipo, monto: monto * 100, categoria, nota, fecha: hoy, hora, fijo_id: null, deuda_id: null, cobro_id: null });
  return {
    sueldo: 60000, meta_ahorro: 5000, ahorro_ideal: 10000, moneda: "USD", listo: true,
    movimientos: [mov(1, "ingreso", 600, "Sueldo"), mov(2, "gasto", 85, "Supermercado", "Compras de la semana"), mov(3, "gasto", 32, "Transporte"),
      mov(4, "gasto", 48, "Comida", "Salida con amigos"), mov(5, "gasto", 12, "Suscripciones", "Música")],
    fijos: [{ id: "ejemplo-f1", nombre: "Internet", monto: 2500, dia: 5, categoria: "Servicios", desde: `${mes}-01` }],
    deudas: [{ id: "ejemplo-d1", nombre: "Celular", tipo: "cuotas", cuota: 4000, dia: 15, cuotas: 6, pagadas_antes: 0, desde: `${mes}-01` }],
    cobros: [],
    aportes: [{ id: "ejemplo-a1", meta_id: "ejemplo-m1", monto: 3000, nota: "", fecha: hoy, hora }],
    metas: [{ id: "ejemplo-m1", nombre: "Viaje", objetivo: 50000, nota: "" }],
  };
}
