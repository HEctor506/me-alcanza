# ¿Me alcanza?

Landing, cuentas, panel con gastos, gastos fijos, deudas, cobros, metas y Excel, y panel de administración. Estado y pendientes: `docs/bitacora.md`.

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
Ver `docs/configurar-servicios.md` (Supabase, Google, Netlify y pagos con Freemius). `npm run verificar:lanzamiento` lista lo que falta.
Copias de seguridad cifradas y cómo restaurarlas: `docs/copias-de-seguridad.md`.

## Dónde quedamos
`docs/bitacora.md`: estado, pendientes y cómo retomar en otra computadora.

