import { z } from "zod";

const origen = z.string().regex(/^[a-z0-9_-]{1,40}$/).nullish().catch(null);

export const esquemaRegistro = z.object({
  correo: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  acepta: z.literal(true),
  origen,
  /** Campo trampa: las personas no lo ven; los robots lo llenan. */
  sitio_web: z.string().max(200).optional(),
});

export const esquemaEvento = z.object({ nombre: z.enum(["visita", "demo_usada"]), origen });
