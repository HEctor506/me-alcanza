# Configurar los servicios

Los nombres de los botones pueden cambiar un poco. Haz las partes en orden: con la 1 y la 2 ya puedes probar en tu computadora.

## 0. Antes de publicar para el público (no hace falta para probar)
1. En `src/config/sitio.ts` pon tu nombre completo en `responsable`.
2. Haz revisar `/privacidad` por un abogado y cambia `revisadaPorAbogado` a `true`.
3. Configura un correo propio para Supabase (ver "Correos" abajo).
4. `npm test`, `npm run build` y `npm run test:e2e` deben pasar.

## 1. Supabase (base de datos y cuentas)
1. Crea un proyecto en supabase.com, plan **Free**. Región: **East US (Ohio)**, la misma donde Netlify ejecuta el servidor. Guarda la contraseña de la base en tu gestor de contraseñas.
2. **SQL Editor → New query**: pega y ejecuta, en este orden y una sola vez cada uno:
   - `supabase/migrations/20261228000100_fase1_lista_espera.sql`
   - `supabase/migrations/20261228000200_fase2_cuentas.sql`
   - `supabase/migrations/20261230000100_admin_con_pro.sql`
   - `supabase/migrations/20261230000200_fase3_dinero.sql`
   - `supabase/migrations/20261231000100_fase4_pro.sql`
   - `supabase/migrations/20261231000200_fase6_admin.sql`
   - `supabase/migrations/20261231000300_cambiar_correo.sql`
   - `supabase/migrations/20261231000400_limites_acceso.sql`
   - `supabase/migrations/20261231000500_fase5_freemius.sql`
3. **Table Editor**: todas las tablas deben mostrar RLS activado (son 16: `lista_espera`, `eventos`, `limites_peticiones`, `perfiles`, `cuentas`, `consentimientos`, `ajustes`, `movimientos`, `gastos_fijos`, `metas`, `aportes_ahorro`, `deudas`, `cobros`, `auditoria_admin`, `suscripciones`, `webhook_eventos`).
4. **Project Settings → API Keys**: copia la clave **publishable** (`sb_publishable_...`) y la **secret** (`sb_secret_...`). La URL del proyecto (`https://xxxx.supabase.co`) está en **Project Settings → Data API**.
5. Pégalas en `.env.local` (ya existe, con `HUELLA_SECRETA` generada): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`. **No pegues la clave secret en chats ni en el código.**
6. **Authentication → URL Configuration**:
   - Site URL: `http://localhost:3000`
   - Redirect URLs: agrega `http://localhost:3000/**`
   - Si un enlace del correo te lleva a la página de inicio en vez de a "Confirma tu correo", falta este paso.
7. **Plantillas de correo: sáltalo mientras uses el correo de Supabase.** Los proyectos Free creados desde el 3 de junio de 2026 no pueden editarlas sin un correo propio (SMTP). La app funciona con las originales (llegan en inglés); abre el enlace en el mismo navegador donde lo pediste.
   - Cuando conectes tu correo propio, en **Authentication → Emails → Templates** pega cada archivo en "Message body":
     - **Confirm sign up**: asunto `Confirma tu correo para ¿Me alcanza?`, cuerpo `supabase/plantillas/confirmar-registro.html`
     - **Reset password**: asunto `Crea una contraseña nueva`, cuerpo `supabase/plantillas/recuperar-contrasena.html`
     - **Change email address**: asunto `Confirma el cambio de correo en ¿Me alcanza?`, cuerpo `supabase/plantillas/cambiar-correo.html`
8. **Authentication → Sign In / Providers → Email**: deja activado **Confirm email** y pon **Minimum password length** en 8. Deja activado también **Secure email change**: al cambiar el correo, la persona confirma en el correo actual y en el nuevo (la app ya explica ese paso).

Reinicia `npm run dev` después de cambiar `.env.local`.

### Correos
El correo que trae Supabase de fábrica solo sirve para probar: envía muy pocos por hora y solo a los correos del equipo de tu organización en Supabase. Prueba con el correo de tu cuenta de Supabase. Antes de abrir el registro al público hay que conectar un servicio de correo propio (por ejemplo Resend) en **Authentication → Emails → SMTP Settings**; se hace en la fase 6.

### Plan Free
Pausa el proyecto tras una semana sin actividad y no hace copias. Revisa el panel cada semana. La copia diaria cifrada y cómo restaurarla están en `docs/copias-de-seguridad.md`.

## 2. Google (opcional: correo y contraseña funcionan sin esto)
El botón "Continuar con Google" aparece solo cuando Google está activado en Supabase.

1. En console.cloud.google.com crea un proyecto llamado `me-alcanza`.
2. **Google Auth Platform → Branding**: nombre `¿Me alcanza?`, tu correo de soporte y de contacto. No subas logo (obliga a una verificación de Google).
3. **Audience**: tipo **External**. Mientras esté en "Testing", agrega tu Gmail en **Test users**; solo esas cuentas podrán entrar. Para dejar entrar a cualquiera, pulsa **Publish app** (con nombre, correo y perfil no hace falta verificación).
4. **Clients → Create client**, tipo **Web application**:
   - Authorized redirect URIs: `https://xxxx.supabase.co/auth/v1/callback` (la dirección exacta aparece en Supabase, en el paso 5).
5. En Supabase, **Authentication → Sign In / Providers → Google**: actívalo y pega el **Client ID** y el **Client secret**. Guarda.
6. Reinicia `npm run dev`. El botón aparece en `/entrar` y `/registro`.

Dentro de TikTok, Instagram o Facebook, Google no deja iniciar sesión. En esos casos la app muestra cómo abrir la página en Chrome o Safari, y deja entrar con correo ahí mismo.

## 3. Netlify (para probar en internet)
Cada publicación gasta créditos del plan gratis: prueba en local antes de subir cambios.

1. Sube el código a GitHub (repositorio privado). `git status` no debe mostrar `.env.local`.
2. En app.netlify.com: **Add new project → Import an existing project → GitHub** → elige `me-alcanza`. `netlify.toml` ya trae la configuración.
3. **Environment variables** (en Project configuration):
   - `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`: las mismas de `.env.local`.
   - `HUELLA_SECRETA`: genera una **nueva** con `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
   - No pongas `ALMACEN_LOCAL` ni `NEXT_PUBLIC_SITE_URL` (sin dominio, Google no indexa el sitio).
4. **Deploy**. Anota la dirección, por ejemplo `https://me-alcanza.netlify.app`.
5. En Supabase, **Authentication → URL Configuration**: cambia Site URL a esa dirección y agrega `https://me-alcanza.netlify.app/**` en Redirect URLs (deja también la de localhost).
6. Prueba: crea una cuenta, confirma el correo, entra con Google, cambia el nombre y elimina la cuenta.

En Google no hay que cambiar nada: el regreso pasa por Supabase.

## 4. Dominio (cuando lo tengas)
1. Cómpralo en Cloudflare Registrar.
2. En Netlify → Domain management, agrégalo y crea en Cloudflare los registros DNS que indique (en modo "DNS only").
3. Cambia `NEXT_PUBLIC_SITE_URL` a `https://tudominio` y vuelve a publicar. Desde ese momento Google puede indexar el sitio.
4. En Supabase cambia Site URL y agrega `https://tudominio/**` en Redirect URLs.

## 5. Freemius (pagos de Pro)
Hecho en la app y probado solo contra un Freemius falso: **primero pruébalo en modo sandbox**.

1. Crea una cuenta en freemius.com y un producto de tipo **SaaS** llamado `¿Me alcanza?`.
2. **Plans**: un plan `Pro` con dos precios en USD: **$2.99 mensual** y **$14.99 anual**. Sin prueba gratis en Freemius (los 14 días los da la app).
3. Copia a Netlify (y a tu `.env.local` para probar), sin pegarlos en chats ni en el código:
   - `FREEMIUS_PRODUCT_ID`: el número del producto (Settings → API & Keys).
   - `FREEMIUS_PLAN_ID`: el número que aparece junto al plan Pro en **Plans**.
   - `FREEMIUS_PUBLIC_KEY` (`pk_...`) y `FREEMIUS_SECRET_KEY` (`sk_...`): Settings → API & Keys.
   - `FREEMIUS_API_TOKEN`: el "API Bearer Authorization Token" de la misma pantalla (no es la clave secreta).
   - `FREEMIUS_SANDBOX=1` solo mientras pruebas. **Bórrala antes de abrir los pagos de verdad.**
4. **Integrations → Webhooks** (o Settings → Webhooks): agrega `https://TU-SITIO/api/freemius/webhook` con todos los eventos de `license.*`, `subscription.*` y `payment.*`.
5. **Plans → Customization → "Redirect Checkout to a custom URL"**: `https://TU-SITIO/pro/listo`.
6. Prueba en sandbox con una cuenta cuya prueba ya terminó (o pide a `/admin` que la termine): Mi cuenta → «Pro al mes» → tarjeta `4242 4242 4242 4242`, cualquier fecha futura y CVC. Debe volver a Mi cuenta con «¡Gracias! Tu pago quedó listo.» y «Pro mensual».
   - Si vuelve con «Estamos confirmando tu pago» y a los pocos segundos ya aparece Pro, llegó el webhook pero la firma del regreso no coincidió: avísale a Claude (la documentación de Freemius describe la firma de dos formas distintas).
   - Si nunca aparece Pro, revisa en Freemius → Webhooks → Events que el aviso llegó con respuesta 200, y en `/admin` la tarjeta «Avisos de pago por revisar».
7. Prueba «Cancelar la renovación» en Mi cuenta: debe decir hasta cuándo sigues con Pro.
8. Cuando todo funcione: borra `FREEMIUS_SANDBOX` en Netlify y vuelve a publicar. `npm run verificar:lanzamiento` lo revisa.

Cómo funciona: el pago se abre con el correo de la cuenta fijo, así Freemius y la app hablan de la misma persona. La app nunca cree lo que dice un aviso: revisa la firma y le pregunta a la API de Freemius el estado real de la licencia. Quien cancela la renovación sigue en Pro hasta la fecha pagada; si una renovación falla, hay 3 días de gracia mientras Freemius reintenta; un reembolso cancelado desde Freemius quita Pro al momento.

## Más adelante
Correos propios y Sentry (fases 6 y 7) se documentan al construirlos.

## Atender una solicitud de datos (plazo: 15 días)
- Lista de espera: `select * from lista_espera where correo = 'x@y.com';` y para borrar `delete from lista_espera where correo = 'x@y.com';`
- Cuenta: la persona puede eliminarla sola en **Mi cuenta**. Para verla: `select u.email, p.*, c.*, k.* from auth.users u join perfiles p on p.id = u.id join cuentas c on c.id = u.id left join consentimientos k on k.usuario_id = u.id where u.email = 'x@y.com';`. Para borrarla: **Authentication → Users → Delete user** (borra también perfil, cuenta y consentimientos).

## Métricas
- Landing: `select nombre, origen, count(*) from eventos group by 1, 2 order by 1, 3 desc;`
- Cuentas por día: `select date(creado_en), count(*) from cuentas group by 1 order by 1 desc;`

## Dar el rol de administrador
`update cuentas set rol = 'admin' where id = (select id from auth.users where email = 'tu@correo.com');` El administrador tiene todas las funciones Pro sin pagar y ve **Admin** en el menú (`/admin`): usuarios, planes, registros por día, visitas de la landing, y puede dar días de Pro o terminar una prueba. Nunca ve montos ni movimientos de nadie. Cada cambio queda en la tabla `auditoria_admin`.
