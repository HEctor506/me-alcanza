# Bitácora de ¿Me alcanza?

Dónde quedamos, qué falta y cómo retomar desde cualquier computadora. La entrada más reciente va primero.
El plan completo está en `docs/plan.md` y los pasos con cada clic en `docs/configurar-servicios.md`.

---

## Retomar en otra computadora

1. Instala **Node 26** y **Google Chrome** (las pruebas de navegador usan Chrome).
2. Trae el código:
   - Primera vez: `git clone https://github.com/HEctor506/me-alcanza.git` y entra a la carpeta.
   - Si ya lo tienes: `git pull`.
3. `npm install`
4. Crea tu `.env.local` (**no se sube a GitHub**, hay que hacerlo en cada computadora):
   - `cp .env.example .env.local`
   - Genera `HUELLA_SECRETA` con `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` y pégala. Puede ser distinta en cada computadora.
   - Copia `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY` desde el panel de Supabase (Project Settings → API Keys y Data API). No las mandes por chat ni las guardes en el repositorio; si quieres tenerlas a mano, usa un gestor de contraseñas.
5. `npm run dev` y abre http://localhost:3000/registro

Sin las claves de Supabase la landing funciona igual (guarda la lista de espera en `.datos-locales/`) y las pantallas de cuenta dicen "El acceso todavía no está configurado".

### Comprobar que todo está bien
    npm test                            # 162 pruebas: cálculo, base de datos, API, acceso, panel, Excel, pagos y copias
    npm run build && npm run test:e2e   # 38 pruebas de navegador contra un Supabase y un Freemius falsos
    npm run lint && npm run tipos

---

## Pendiente de tu parte

### En esta computadora (Windows de la casa)
- [ ] Completar `SUPABASE_URL` en `.env.local` (las dos claves ya están). Va así: `https://xxxx.supabase.co`, sin barra al final. Está en Supabase → Project Settings → Data API.

### Para ver todo funcionando (hacer primero)
- [ ] Supabase → SQL Editor: ejecutar `supabase/migrations/20261230000100_admin_con_pro.sql` (se puede repetir sin problema).
- [ ] Ejecutar **una sola vez cada una, en este orden**:
  - [ ] `supabase/migrations/20261230000200_fase3_dinero.sql`
  - [ ] `supabase/migrations/20261231000100_fase4_pro.sql`
  - [ ] `supabase/migrations/20261231000200_fase6_admin.sql`
  - [ ] `supabase/migrations/20261231000300_cambiar_correo.sql`
  - [ ] `supabase/migrations/20261231000400_limites_acceso.sql`
  - [ ] `supabase/migrations/20261231000500_fase5_freemius.sql`
  - **Sin estas, `/panel` muestra un error.** Si una falla diciendo que algo "already exists", ya estaba ejecutada: sigue con la siguiente.
- [ ] Darte el rol de administrador (cambia el correo): `update public.cuentas set rol = 'admin' where id = (select id from auth.users where email = 'tu@correo.com') returning rol;`
- [ ] Entrar a `/panel`: pedirá aceptar la privacidad nueva. Probar sueldo, un gasto, un gasto fijo, una meta, una deuda, un cobro y «Descargar Excel».
- [ ] Entrar a `/admin` (aparece «Admin» en el menú).

### Supabase (ya avanzado)
- [x] Proyecto creado, migraciones de las fases 1 y 2 ejecutadas y claves en `.env.local` (comprobado el 30 dic).
- [ ] Table Editor: revisar que todas las tablas muestran RLS activado.
- [ ] Authentication → URL Configuration: Site URL `http://localhost:3000` y Redirect URLs `http://localhost:3000/**`.
- [ ] Authentication → Sign In / Providers → Email: contraseña mínima 8.
- [ ] Plantillas de correo en español: solo se pueden pegar cuando haya correo propio (SMTP). Mientras tanto llegan en inglés.

### Google (opcional; correo y contraseña funcionan sin esto)
- [ ] Google Cloud: proyecto `me-alcanza`, Branding (sin logo), Audience External con tu Gmail en Test users, cliente **Web application** con la redirect URI `https://xxxx.supabase.co/auth/v1/callback`.
- [ ] Supabase → Sign In / Providers → Google: activarlo y pegar Client ID y Client secret.
- [ ] Reiniciar `npm run dev`: aparece "Continuar con Google" en `/entrar` y `/registro`.

### Para probar en internet (Netlify gratis), cuando la versión local te guste
- [ ] Importar el repositorio en app.netlify.com (Add new project → Import from GitHub).
- [ ] Variables: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` y una `HUELLA_SECRETA` **nueva**. Sin `ALMACEN_LOCAL` ni `NEXT_PUBLIC_SITE_URL`.
- [ ] Agregar `https://<tu-sitio>.netlify.app/**` en las Redirect URLs de Supabase y poner esa dirección como Site URL.

### Pagos con Freemius (fase 5, cuando quieras cobrar)
- [ ] Cuenta en freemius.com, producto **SaaS** y plan Pro con $2.99 al mes y $14.99 al año (pasos en `docs/configurar-servicios.md`, parte 5).
- [ ] En Netlify, con los valores de Freemius: `FREEMIUS_PRODUCT_ID`, `FREEMIUS_PLAN_ID`, `FREEMIUS_PUBLIC_KEY`, `FREEMIUS_SECRET_KEY`, `FREEMIUS_API_TOKEN` y, solo para probar, `FREEMIUS_SANDBOX=1`.
- [ ] En Freemius: webhook `https://TU-SITIO/api/freemius/webhook` y regreso del pago `https://TU-SITIO/pro/listo`.
- [ ] Un pago de prueba (tarjeta 4242 4242 4242 4242) y una cancelación. Contarle a Claude si vuelve con «Estamos confirmando tu pago».
- [ ] Borrar `FREEMIUS_SANDBOX` antes de cobrar de verdad.

### Copias de seguridad (fase 7)
- [ ] Generar la frase `COPIA_CLAVE` y guardarla en tu gestor de contraseñas (`docs/copias-de-seguridad.md`).
- [ ] Crear los secretos `DATABASE_URL` y `COPIA_CLAVE` en GitHub y subir el flujo de ejemplo `.github/workflows/copia-diaria.yml` (está en el mismo documento).
- [ ] Probar una restauración en un proyecto nuevo de Supabase.

### Antes de abrir la app al público (no hace falta para probar)
- [ ] Tu nombre completo en `responsable` (`src/config/sitio.ts`).
- [ ] Revisión de `/privacidad` por un abogado; luego `revisadaPorAbogado: true`. Debe mencionar a Freemius (cobra y guarda los datos del pago).
- [ ] Correo propio (SMTP, por ejemplo Resend) en Supabase. Fase 6.
- [ ] Dominio (Cloudflare Registrar).

---

## Decisiones tomadas
- **Supabase** para la base de datos y las cuentas, y **Netlify gratis** para probar en internet (28 dic 2026).
- Primero se revisa cada fase en local y después se publica (cada publicación gasta créditos de Netlify).
- Las claves de Supabase solo se usan en el servidor: el navegador nunca habla con Supabase.
- Los enlaces de los correos se confirman con un botón, para que los antivirus de Outlook y Hotmail no los gasten.
- Quien entra con Google acepta la privacidad y declara su edad en `/bienvenida`. Esa pantalla vuelve a salir cada vez que cambia la versión de la política.
- El resto (precios, prueba de 14 días, solo USD, mayores de 18) está en `docs/plan.md`.

## Preguntas abiertas
- **Decidido por Claude, confirmar:** en Gratis se puede seguir marcando cuotas de deudas como pagadas (el plan dice "solo lectura"). Sin eso la app diría para siempre que la cuota está atrasada, porque las deudas siguen contando en el cálculo. Borrar lo propio también se permite siempre.
- **Decidido por Claude, confirmar:** lo que cobras de «Te deben» se suma al sueldo esperado (no queda "dentro" del sueldo como los demás ingresos), porque es dinero devuelto, no sueldo.
- **Sin decidir (a propósito):** quien elimina su cuenta y se registra de nuevo recibe otra prueba de 14 días. Los pagos no lo cambian: la prueba la sigue dando la app al registrarse.
- **Decidido por Claude, confirmar:** eliminar la cuenta no pide la contraseña (cambiar el correo y la contraseña sí). Agregarlo es fácil si lo quieres.
- **Decidido por Claude, confirmar:** si una renovación de Pro falla, la persona sigue 3 días en Pro mientras Freemius reintenta. Quien cancela la renovación sigue en Pro hasta la fecha pagada.
- **Decidido por Claude, confirmar:** pagar durante la prueba de 14 días es posible; Freemius empieza a contar desde el pago (los días de prueba que quedaban no se suman).

## Notas técnicas
- Next.js 16: `middleware` ahora se llama `proxy` (`src/proxy.ts`) y `export const dynamic` ya no existe (se usa `connection()`). Antes de cambiar algo de Next, leer `node_modules/next/dist/docs/`.
- En Windows, Hyper-V reserva rangos de puertos (ver con `netsh interface ipv4 show excludedportrange protocol=tcp`). Por eso las pruebas de navegador usan los puertos 4310 y 4311. Si fallan con `EACCES`, elegir otros fuera de esos rangos en `playwright.config.ts` y `pruebas/e2e/`.
- `pruebas/e2e/supabase-falso.mjs` imita Supabase Auth y la API REST con las migraciones reales en un Postgres embebido. Si la app empieza a usar otra función de Supabase, hay que agregarla ahí.
- Las migraciones también corren en local (PGlite) con `supabase/local/auth-simulado.sql`, que imita lo mínimo del esquema `auth`.

---

## Historial

### 31 dic 2026 (tarde): cambiar el correo, seguridad, copias y Freemius
Hecho por Claude en la nube, en la rama `nube/fase7-y-freemius` (sin unir a `main`, sin publicar). Probado solo contra el Supabase falso y un Freemius falso. **Nada de esto se probó contra servicios reales.**

**Cambiar el correo** (`/cuenta`, sección «Correo»)
- Pide el correo nuevo y la contraseña (quien entra solo con Google no tiene contraseña y no se le pide). Supabase envía el enlace; con «Secure email change» (viene activado) hay que confirmar en el correo actual y en el nuevo, y la app explica ese paso.
- Mientras no se confirma, Mi cuenta muestra el cambio pendiente y se sigue entrando con el correo de siempre.
- Límite por persona: 5 pedidos por hora. Cambiar la contraseña ahora tiene 10 intentos cada 15 minutos.
- Plantilla en español `supabase/plantillas/cambiar-correo.html` (para cuando haya correo propio).

**Seguridad (fase 7)**
- Páginas de la cuenta, panel, admin y acceso: CSP con nonce y `'strict-dynamic'` (el navegador solo corre los scripts de esa visita). Landing y privacidad, que son estáticas, siguen con su CSP. Todas: HSTS de 2 años con subdominios (sin "preload"), `frame-ancestors 'none'` y `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` y `Cross-Origin-Opener-Policy`.
- Revisión de acciones y rutas. Encontrado y corregido: Supabase ve la IP del servidor de Netlify y no la de cada persona, así que sus límites no frenaban a nadie en particular. Ahora entrar, registrarse, recuperar y reenviar tienen límite propio: 30 intentos cada 10 minutos por persona (huella de la IP) y 10 por correo (huella del correo). No se guardan IPs ni correos.
- Sin cambios (estaban bien): el panel y el admin exigen sesión y validan todo; las APIs públicas revisan el origen, el tamaño y el límite; Next protege las Server Actions contra envíos desde otras webs.
- Para decidir: eliminar la cuenta no pide contraseña (ver "Preguntas abiertas"). `/auth/salir` cierra sesión con un enlace (otra web podría cerrarte la sesión, nada más).

**Copias de seguridad**: `scripts/copia-de-seguridad.sh` (pg_dump cifrado con openssl, lee `DATABASE_URL` y `COPIA_CLAVE`) y `scripts/restaurar-copia.sh`. Cómo programarla y restaurar: `docs/copias-de-seguridad.md`. Probada de punta a punta contra un Postgres local de prueba; **sin probar contra Supabase ni en GitHub Actions**.

**Freemius (fase 5)**, apagado hasta que pongas las variables
- Gratis ve los precios en Mi cuenta (y «Pasar a Pro» en el panel). El pago se abre en Freemius con el correo de la cuenta fijo.
- `/api/freemius/webhook` revisa la firma, procesa cada aviso una sola vez y le pregunta a la API de Freemius el estado real de la licencia. `/pro/listo` hace lo mismo al volver del pago.
- Tablas `suscripciones` y `webhook_eventos`. `plan_actual` da Pro con una suscripción vigente. Cancelar la renovación desde Mi cuenta: sigue en Pro hasta la fecha pagada.
- `/admin` muestra cuántos pagan y los avisos que no encontraron cuenta.
- **Sin probar contra Freemius real.** Dudas que solo resuelve un pago de prueba: la documentación de Freemius describe la firma del regreso de dos formas (se usó la del ejemplo en PHP, HMAC con la clave secreta) y no muestra todos los campos de un aviso. Si la firma del regreso no coincide, el webhook igual da Pro unos segundos después.
- Falta: la revisión diaria que corrige avisos perdidos (necesita una tarea programada en Netlify) y mencionar a Freemius en la privacidad.

**Pruebas:** 162 unitarias y 38 de navegador en verde (eran 139 y 26). También se corrigió una carrera en la prueba de «Continuar con Google».

### 31 dic 2026: Fase 3 completa, Fase 4 (Pro) y panel de administración (fase 6)
Hecho en local y probado contra un Supabase falso. **Falta ejecutar las migraciones nuevas en el Supabase real** (ver arriba).

**Fase 3, lo que faltaba**
- Editar gastos fijos y metas. Historial de ahorro con botón para borrar un aporte (sin dejar la meta en negativo).
- Calendario: marca ingresos y días de pago de fijos y cuotas; tocar un día anota en esa fecha.
- Iconos PNG de 192 y 512 para instalar en Android (`/iconos/192`, `/iconos/512`).
- Límite de 90 cambios por minuto por persona en el panel.

**Fase 4 (Pro)**
- Deudas en cuotas: total, ya pagadas, día de pago y primera cuota pendiente; «Pagar cuota» anota el gasto y no deja pasar del total. Cuentan en «¿Me alcanza?».
- «Te deben»: a quién le prestaste y cuánto. «Ya me pagó» anota el ingreso; «Deshacer» lo quita.
- Metas ilimitadas en Pro. Exportar todo a Excel (`.xlsx`, seis hojas) desde el panel.
- Límites del plan en la base: al terminar la prueba, deudas, cobros y metas extra quedan en solo lectura.
- Privacidad ampliada (versión `borrador-2026-12-31-pro`): menciona los nombres de quien te debe y la descarga.

**Fase 6, lo que no necesita servicios externos**
- `/admin` (solo rol `admin`): usuarios con búsqueda, planes, registros por día, visitas de la landing, dar días de Pro o terminar una prueba, y la auditoría de esos cambios. La base nunca le entrega montos ni movimientos.

**Pruebas:** 139 unitarias y 26 de navegador en verde, también repitiendo la tanda completa 3 veces seguidas (78 de 78).
- La inestabilidad del 30 dic era la prueba de «Continuar con Google»: con la máquina cargada, sus cuatro redirecciones pasaban de los 5 s de espera, y el Supabase falso podía crear el usuario de Google dos veces si dos pruebas entraban a la vez. Corregidas las dos cosas.

**Falta**
- Fase 5 (Freemius): necesita tu cuenta de Freemius (ver "Pendiente de tu parte").
- Fase 6, correos transaccionales: necesitan correo propio (SMTP, por ejemplo Resend).
- Fase 7: textos legales revisados, dominio, copia de seguridad (necesita la contraseña de la base) y checklist.
- Instalación en el celular sin probar en un teléfono real. Sin «Deshacer» ni datos de ejemplo.

### 30 dic 2026: Fase 3 (panel Gratis), primera versión
Hecha en local y probada contra un Supabase falso. **Falta ejecutar sus migraciones en el Supabase real.**

**Hecho**
- `/panel`: «¿Me alcanza?» con datos propios (incluye pagos atrasados), anotar, editar y borrar gastos e ingresos, calendario y resumen por categoría, cambio de mes, gastos fijos con «Marcar pagado», sueldo y ahorro mensual, metas (guardar y retirar).
- Base de datos: `ajustes`, `movimientos`, `gastos_fijos`, `metas`, `aportes_ahorro`, con RLS y acceso solo por funciones. El límite de 1 meta en Gratis se aplica en la base.
- El rol `admin` tiene Pro siempre.
- Manifiesto para instalar en el celular.
- Privacidad ampliada a los datos de dinero (versión `borrador-2026-12-30-gastos`).

**Falta o quedó simple**
- Instalación en el celular sin probar en un teléfono real; faltan iconos PNG de 192 y 512.
- Gastos fijos y metas no se editan (solo se borran). El gasto fijo no tiene categoría propia.
- No hay historial de ahorros ni forma de borrar un aporte (se corrige con «Retirar»).
- El calendario no marca vencimientos ni permite anotar tocando un día (se usa el campo Fecha).
- No hay «Deshacer» (hay confirmación antes de borrar) ni datos de ejemplo.
- Las acciones del panel no tienen límite de peticiones por minuto, solo topes de filas.
- Al terminar la prueba, las metas extra aún admiten aportes; deben quedar en solo lectura (fase 4).
- **Pruebas de navegador inestables:** pasaron las 21 en una tanda completa, pero en la última fallaron 2 de acceso (entrar con Google y accesibilidad de las pantallas de acceso): 19 de 21. Antes hubo otras tandas con tiempos agotados. Falta encontrar la causa.

**Siguiente:** hecho el 31 dic (ver arriba).

### 28 dic 2026: Fase 2 (acceso)
Hecho en local y probado contra un Supabase falso. **Falta conectar el Supabase real** (ver "Pendiente de tu parte").
- Pantallas: `/registro`, `/entrar`, `/recuperar`, `/auth/confirmar`, `/nueva-contrasena`, `/bienvenida`, `/panel` (provisional, con la calculadora), `/cuenta` y `/cuenta-eliminada`.
- Base de datos: `perfiles`, `cuentas` (rol y fin de la prueba) y `consentimientos`, con RLS. Un disparador crea todo al registrarse y eliminar la cuenta lo borra en cascada.
- Aviso en TikTok, Instagram, Facebook y WebViews de Android, con "Abrir en Chrome" y "Copiar el enlace".
- Privacidad actualizada para cubrir cuentas (versión `borrador-2026-12-28-cuentas`).
- Plantillas de correo en español en `supabase/plantillas/`.
- 116 pruebas unitarias y 20 de navegador en verde.

### 28 dic 2026: Fase 1 (landing)
Landing con demo sin cuenta, precios, preguntas frecuentes, lista de espera, SEO y borrador de privacidad. Subida a GitHub y sin publicar.
