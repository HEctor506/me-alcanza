# ¿Me alcanza?

Fase 1: landing con demo y lista de espera. Fase 2: cuentas (correo y contraseña, Google, recuperación, perfil, eliminar cuenta).

## En tu computadora
Requiere Node 26.

    npm install
    npm run dev                  # http://localhost:3000

`.env.local` guarda la configuración (no se sube a GitHub). Sin las claves de Supabase la landing funciona con un
Postgres embebido en `.datos-locales/`, y las pantallas de cuenta avisan que falta configurarlas.
Cómo conectar Supabase y Google: `docs/configurar-servicios.md`.

Pantallas de la fase 2: `/registro`, `/entrar`, `/recuperar`, `/panel` y `/cuenta`.

## Pruebas
    npm test                     # cálculo, base de datos (RLS y cuentas), API y acceso
    npm run build && npm run test:e2e   # navegador (usa Google Chrome) contra un Supabase falso
    npm run lint && npm run tipos

Las pruebas de navegador levantan `pruebas/e2e/supabase-falso.mjs`, que imita Supabase Auth y corre las migraciones
reales en un Postgres embebido. No tocan tu proyecto de Supabase.

## Publicar
Ver `docs/configurar-servicios.md`. `npm run verificar:lanzamiento` lista lo que falta.

## Dónde quedamos
`docs/bitacora.md`: estado, pendientes y cómo retomar en otra computadora.

