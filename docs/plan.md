# Plan de ¿Me alcanza?

Aprobado el 28 de diciembre de 2026.

## Estado
| Fase | Qué incluye | Estado |
|---|---|---|
| 1. Landing | Demo sin cuenta, precios, preguntas, lista de espera, SEO y borrador de privacidad | Hecha en local y subida a GitHub. Sin publicar |
| 2. Acceso | Google, correo y contraseña, recuperación, perfil, eliminar cuenta, aviso en TikTok/Instagram | Hecha en local y probada contra un Supabase falso. Falta conectar el Supabase real y Google |
| 3. Panel Gratis | Gastos, gastos fijos, "¿Me alcanza?", resumen, 1 meta, PWA | Hecha en local (31 dic). Falta probar la instalación en un celular |
| 4. Pro | Metas ilimitadas, deudas, cobros, exportar `.xlsx`, límites por plan | Hecha en local (31 dic) |
| 5. Freemius | Checkout, webhook, cancelación, pruebas en sandbox | Hecha en local (31 dic) contra un Freemius falso. Falta la cuenta de Freemius y un pago de prueba en sandbox |
| 6. Administrador y correos | Usuarios, planes, métricas, correos transaccionales | Administrador hecho en local (31 dic). Correos: falta correo propio (SMTP) |
| 7. Lanzamiento | Textos legales, seguridad, restaurar una copia, despliegue, checklist | Seguridad (cabeceras, CSP, límites) y copia cifrada hechas en local (31 dic). Faltan textos legales, programar la copia, dominio, despliegue y checklist |

Al final de cada fase: ejecutarla, probarla y decir qué quedó hecho y qué falta.

## Decisiones
- Pro: $2.99 al mes o $14.99 al año. 14 días de Pro al registrarse, sin tarjeta.
- Al terminar la prueba, deudas, cobros y metas extra quedan en solo lectura. Las deudas siguen contando en el cálculo.
- Copias: una diaria cifrada propia; Supabase Pro cuando los ingresos lo cubran.
- Solo USD, mayores de 18, gastos fijos en el plan Gratis, se necesita conexión para guardar.
- Supabase (base y cuentas) y Netlify gratis para las pruebas en internet (28 de diciembre de 2026).

## Arquitectura
Next.js, TypeScript, Tailwind, Supabase y Netlify.
- Un único módulo de cálculo con pruebas, para la demo y el panel.
- RLS en todas las tablas, validación en servidor y límites del plan también en la base de datos.
- La prueba de 14 días la controla la app.
- El webhook de Freemius verifica la firma, consulta el estado real y actualiza el acceso; una revisión diaria corrige avisos perdidos (pendiente).
- El administrador ve usuarios, planes y métricas, nunca los movimientos de nadie.
- Analítica propia sin cookies; Sentry sin montos ni notas.

## Modelo de datos
| Grupo | Tablas |
|---|---|
| Cuenta | `perfiles` (editable), `cuentas` (rol y prueba; solo servidor), `consentimientos` |
| Dinero | `movimientos`, `gastos_fijos`, `deudas`, `cobros`, `metas`, `aportes_ahorro` |
| Pagos | `suscripciones`, `webhook_eventos` |
| Operación | `lista_espera`, `eventos`, `limites_peticiones`, `auditoria_admin` |

Ya existen todas. La fase 3 agregó además `ajustes`.

## Fase 2: cómo funciona el acceso
- Todo pasa por el servidor: el navegador nunca habla con Supabase y las claves no salen del servidor.
- El proxy (`src/proxy.ts`) renueva la sesión en las páginas de la cuenta; cada página privada la vuelve a verificar.
- Al crearse un usuario, un disparador en la base crea su perfil, su cuenta con 14 días de Pro y, si vino del formulario, su consentimiento. Quien entra con Google acepta en `/bienvenida`, que también aparece cuando cambia la versión de la privacidad.
- Los enlaces de los correos se confirman con un botón, para que los antivirus del correo (Outlook, Hotmail) no los gasten al revisarlos.
- Eliminar la cuenta borra el usuario con la clave secreta y todo lo suyo cae en cascada.

## Pendiente
- Nombre completo del responsable.
- Revisión legal de la privacidad (ya cubre cuentas, como borrador).
- Correo propio (SMTP) en Supabase antes de abrir el registro: el de fábrica solo envía al equipo y pocos por hora.
- Dominio.
- Quien elimina su cuenta y se registra de nuevo recibe otra prueba de 14 días. Sigue sin decidir si se evita (la fase 5 no lo cambió).
- Revisión diaria que corrige avisos perdidos de Freemius (necesita una tarea programada).
