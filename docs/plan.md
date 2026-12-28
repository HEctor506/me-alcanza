# Plan de ¿Me alcanza?

Aprobado el 28 de diciembre de 2026.

## Estado
| Fase | Qué incluye | Estado |
|---|---|---|
| 1. Landing | Demo sin cuenta, precios, preguntas, lista de espera, SEO y borrador de privacidad | Hecha en local y subida a GitHub. Sin publicar |
| 2. Acceso | Google, correo y contraseña, recuperación, perfil, eliminar cuenta, aviso en TikTok/Instagram | Pendiente |
| 3. Panel Gratis | Gastos, gastos fijos, "¿Me alcanza?", resumen, 1 meta, PWA | Pendiente |
| 4. Pro | Metas ilimitadas, deudas, cobros, exportar `.xlsx`, límites por plan | Pendiente |
| 5. Freemius | Checkout, webhook, cancelación, pruebas en sandbox | Pendiente |
| 6. Administrador y correos | Usuarios, planes, métricas, correos transaccionales | Pendiente |
| 7. Lanzamiento | Textos legales, seguridad, restaurar una copia, despliegue, checklist | Pendiente |

Al final de cada fase: ejecutarla, probarla y decir qué quedó hecho y qué falta.

## Decisiones
- Pro: $2.99 al mes o $14.99 al año. 14 días de Pro al registrarse, sin tarjeta.
- Al terminar la prueba, deudas, cobros y metas extra quedan en solo lectura. Las deudas siguen contando en el cálculo.
- Copias: una diaria cifrada propia; Supabase Pro cuando los ingresos lo cubran.
- Solo USD, mayores de 18, gastos fijos en el plan Gratis, se necesita conexión para guardar.

## Arquitectura
Next.js, TypeScript, Tailwind, Supabase y Netlify.
- Un único módulo de cálculo con pruebas, para la demo y el panel.
- RLS en todas las tablas, validación en servidor y límites del plan también en la base de datos.
- La prueba de 14 días la controla la app.
- El webhook de Freemius verifica la firma, consulta el estado real y actualiza el acceso; una revisión diaria corrige avisos perdidos.
- El administrador ve usuarios, planes y métricas, nunca los movimientos de nadie.
- Analítica propia sin cookies; Sentry sin montos ni notas.

## Modelo de datos
| Grupo | Tablas |
|---|---|
| Cuenta | `perfiles` (editable), `cuentas` (rol y prueba; solo servidor), `consentimientos` |
| Dinero | `movimientos`, `gastos_fijos`, `deudas`, `cobros`, `metas`, `aportes_ahorro` |
| Pagos | `suscripciones`, `webhook_eventos` |
| Operación | `lista_espera`, `eventos`, `limites_peticiones`, `auditoria_admin` |

De estas tablas, la fase 1 creó `lista_espera`, `eventos` y `limites_peticiones`.

## Pendiente
- Nombre completo del responsable.
- Revisión legal de la privacidad.
- Dominio y cuentas de Supabase y Netlify (no conectar hasta nuevo aviso).
