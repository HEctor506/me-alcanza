import { z } from "zod";
import { LARGO_CONTRASENA } from "@/lib/acceso/contrasena";

// Sin compilar validadores con Function(): la CSP estricta no permite eval y Zod lo intenta para ir más rápido.
z.config({ jitless: true });

const origen = z.string().regex(/^[a-z0-9_-]{1,40}$/).nullish().catch(null);

export const esquemaRegistro = z.object({
  correo: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  acepta: z.literal(true),
  origen,
  /** Campo trampa: las personas no lo ven; los robots lo llenan. */
  sitio_web: z.string().max(200).optional(),
});

export const esquemaEvento = z.object({ nombre: z.enum(["visita", "demo_usada"]), origen });

// --- Acceso (fase 2) ---
export { LARGO_CONTRASENA };

const correo = z.string().trim().toLowerCase().max(254).pipe(z.email());
const contrasena = z.string().min(LARGO_CONTRASENA.min).max(LARGO_CONTRASENA.max);
const nombre = z.string().trim().max(60);

export const esquemaRegistroCuenta = z.object({ nombre, correo, contrasena, acepta: z.literal("si") });
export const esquemaEntrar = z.object({ correo, contrasena: z.string().min(1).max(LARGO_CONTRASENA.max) });
export const esquemaCorreo = z.object({ correo });
export const esquemaNuevaContrasena = z.object({ contrasena });
export const esquemaNombre = z.object({ nombre });
/** Lo que trae el enlace del correo. "email" es la confirmación de registro. */
export const esquemaEnlace = z.object({
  token_hash: z.string().regex(/^[A-Za-z0-9_-]{8,200}$/),
  type: z.enum(["email", "signup", "recovery", "email_change"]),
});
