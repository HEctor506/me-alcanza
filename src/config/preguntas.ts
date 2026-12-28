import { sitio } from "./sitio";

export const preguntas: { p: string; r: string }[] = [
  { p: "¿Cuándo sale la app?", r: "Todavía no hay fecha: la estamos construyendo. Si dejas tu correo, te avisamos cuando esté lista." },
  { p: "¿Cómo sabe si me alcanza?", r: "Toma lo que te entra al mes y le resta lo que ya gastaste, los pagos que te faltan (también los atrasados) y lo que quieres ahorrar. Lo que queda es tu dinero libre, y con eso compara el precio." },
  { p: "¿Se conecta a mi banco?", r: "No. Tú anotas tus movimientos y nunca te pediremos claves bancarias." },
  { p: "¿Qué pasa con los números que escribo en la prueba?", r: "Se calculan en tu dispositivo. No los recibimos ni los guardamos." },
  { p: `¿Qué pasa cuando terminan los ${sitio.diasDePrueba} días de Pro?`, r: "Pasas al plan Gratis y no se te cobra nada, porque no pedimos tarjeta. No se borra nada: tus deudas, cobros y metas extra quedan en solo lectura, y las deudas siguen contando en el cálculo." },
  { p: "¿Cómo se paga el plan Pro?", r: "Al lanzar la app, el pago se hará en la página segura de Freemius, que también emite el recibo. Verás el total, con impuestos, antes de confirmar." },
  { p: "¿Funciona en el celular y en la computadora?", r: "Sí, se usará desde el navegador en los dos y podrás instalarla en el celular. Eso está incluido en el plan Gratis." },
];
