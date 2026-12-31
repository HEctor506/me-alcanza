/** Largo de las contraseñas. Aparte de validacion.ts para que las pantallas no carguen Zod en el navegador. */
export const LARGO_CONTRASENA = { min: 8, max: 72 } as const; // 72: límite de bcrypt, que usa Supabase
