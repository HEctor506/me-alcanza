# ¿Me alcanza?

Fase 1: landing con demo y lista de espera.

## En tu computadora
Requiere Node 26.

    npm install
    cp .env.example .env.local   # y completa HUELLA_SECRETA
    npm run dev                  # http://localhost:3000

Los correos se guardan en `.datos-locales/` (Postgres embebido).

## Pruebas
    npm test                     # cálculo, base de datos (RLS) y API
    npm run build && npm run test:e2e   # navegador (usa Google Chrome)
    npm run lint && npm run tipos

## Publicar
Ver `docs/configurar-servicios.md`. `npm run verificar:lanzamiento` lista lo que falta.
