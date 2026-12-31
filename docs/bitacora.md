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
    npm test                            # 160 pruebas: cálculo, base de datos, API, acceso, panel y Excel
    npm run build && npm run test:e2e   # 26 pruebas de navegador contra un Supabase falso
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
  - [ ] `supabase/migrations/20261231090000_panel_referencia.sql` (panel nuevo, rama `nube/panel-referencia`)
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

### Antes de abrir la app al público (no hace falta para probar)
- [ ] Tu nombre completo en `responsable` (`src/config/sitio.ts`).
- [ ] Revisión de `/privacidad` por un abogado; luego `revisadaPorAbogado: true`.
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
- Quien elimina su cuenta y se registra de nuevo recibe otra prueba de 14 días. ¿Se evita? Decidir en la fase 5.
- **Decidido por Claude, confirmar:** en Gratis se puede seguir marcando cuotas de deudas como pagadas (el plan dice "solo lectura"). Sin eso la app diría para siempre que la cuota está atrasada, porque las deudas siguen contando en el cálculo. Borrar lo propio también se permite siempre.
- ~~Lo que cobras de «Te deben» se suma al sueldo esperado.~~ Cambiado el 31 dic con el panel nuevo: ahora es un ingreso más, como en la referencia (ver Historial).
- Cambiar el correo de la cuenta no está hecho; por ahora se pide por correo.

## Notas técnicas
- Next.js 16: `middleware` ahora se llama `proxy` (`src/proxy.ts`) y `export const dynamic` ya no existe (se usa `connection()`). Antes de cambiar algo de Next, leer `node_modules/next/dist/docs/`.
- En Windows, Hyper-V reserva rangos de puertos (ver con `netsh interface ipv4 show excludedportrange protocol=tcp`). Por eso las pruebas de navegador usan los puertos 4310 y 4311. Si fallan con `EACCES`, elegir otros fuera de esos rangos en `playwright.config.ts` y `pruebas/e2e/`.
- `pruebas/e2e/supabase-falso.mjs` imita Supabase Auth y la API REST con las migraciones reales en un Postgres embebido. Si la app empieza a usar otra función de Supabase, hay que agregarla ahí.
- Las migraciones también corren en local (PGlite) con `supabase/local/auth-simulado.sql`, que imita lo mínimo del esquema `auth`.

---

## Historial

### 31 dic 2026: panel nuevo, igual a la referencia (rama `nube/panel-referencia`)
Hecho en la nube, sin tocar `main`, Netlify ni servicios externos. **Falta ejecutar en el Supabase real** la migración `20261231090000_panel_referencia.sql` (ver arriba) y unir la rama cuando te guste.

**Qué cambió**
- `/panel` ahora se ve y funciona como `Referencia/app-me-alcanza.html`: los mismos colores, letras, tarjetas y textos. Tiene tres vistas arriba: **Dinero**, **Tabla** y **Ahorros** (la dirección cambia a `#tabla` o `#ahorros`, como en la referencia).
- **Dinero:** escribir el monto y pulsar Enter registra el pago con el día y la hora. Botones +5, +10…, categorías opcionales y nota. Calendario del mes (rojo más fuerte donde gastaste más, punto celeste si hubo ingreso, punto amarillo si vence un pago); tocar otro día registra en ese día y a la hora que elijas. «¿Me alcanza para…?» con nombre y precio. Resumen (entró, salió, balance, promedio por día), «En qué se va el dinero», movimientos del mes, compromisos con pestañas (gastos fijos, mis deudas, me deben) y ajustes (sueldo y moneda).
- **Tabla:** todos los movimientos del mes con buscador, filtro (pagos, ingresos, deudas, por cobrar), totales y orden por columna.
- **Ahorros:** total ahorrado, barra del mes con tu mínimo e ideal, racha de meses cumpliendo, guardar o retirar (para una meta o para todas), metas con anillo de avance y fecha estimada, y el historial.
- Al empezar aparece «Empecemos (30 segundos)» (moneda, sueldo, ahorro) con la opción de ver **datos de ejemplo**.
- Borrar algo pide confirmación y después ofrece **«Deshacer»** por unos segundos.
- Del boceto: el círculo amarillo arriba a la derecha abre el menú de la cuenta (nombre, correo, plan, Mi cuenta, Admin si eres admin, Cerrar sesión y Eliminar cuenta). En `/panel` ya no sale la barra de arriba de antes; `/cuenta` y `/admin` siguen igual.
- Todo sigue guardándose en Supabase con las funciones de siempre, el límite por minuto y las reglas de Pro y Gratis.

**Lo que funciona distinto al panel anterior**
- Lo que te devuelven («Ya me pagó») ahora es **un ingreso más**, como en la referencia. Antes se sumaba aparte al sueldo esperado. Ahora solo sube la cuenta si tus ingresos del mes pasan tu sueldo.
- Si no pones cuánto quieres ahorrar, la app usa **$50 al mes** como mínimo (así lo hace la referencia). Antes era $0.
- Cada movimiento guarda **la hora**. Los de hoy usan la hora de Ecuador del servidor; los de otro día, la hora que elijas.
- Las categorías son las de la referencia. Los pagos de cuotas y cobros viejos pasan a llamarse «Deudas» y «Cobro de deuda».
- Los gastos fijos tienen **categoría** (al pagarlos, el gasto queda en esa categoría).
- Hay **deudas fijas sin fin** (por ejemplo un pago mensual a la familia) además de las deudas en cuotas. Si pones más cuotas pagadas que el total, se ajusta solo en vez de dar error.
- Ahorros con **fondo general**: lo que guardas «para todas las metas» cuenta para cada una. Se puede **retirar**, pero nunca más de lo guardado.
- Borrar una meta ya no borra lo ahorrado: pasa al fondo general.
- Ya no hay botón **Editar** para movimientos, fijos, deudas ni cobros (la referencia no lo tiene). Se borra y se vuelve a crear, con «Deshacer» por si fue un error. Las metas sí se editan.
- Puedes elegir **moneda** (dólar, colón, peso mexicano, etc.) y los montos se escriben como en Ecuador: `$1.234,50`.

**Dónde no es igual a la referencia, y por qué**
- **Tres cálculos de «¿Me alcanza?» se dejaron como estaban** porque la referencia tiene errores que ya se habían corregido en la fase 1: (1) lo que ya ahorraste este mes se descuenta, (2) si el mes va en negativo eso se suma a lo que te falta, y (3) los pagos atrasados de meses anteriores también cuentan.
- **Excel:** la referencia baja un CSV del mes («Descargar para Excel (CSV)»). Aquí se mantiene el Excel completo (`.xlsx`) que ya existía, y solo para Pro, como pide el plan. Si la moneda no es dólar, el Excel igual muestra «$».
- **Datos de ejemplo:** en la referencia se pueden tocar; aquí se ven pero no se guardan (sale un aviso), para no mezclarlos con tus datos reales.
- **Plan Gratis:** la referencia no tiene planes. En Gratis las pestañas de deudas y «me deben» muestran un aviso en lugar del formulario, «Ya me pagó» no aparece, y en Ahorros solo la primera meta recibe ahorros. En Tabla sale «Descargar para Excel es del plan Pro.».
- **Colores un poco más oscuros** en el botón «Pago / gasto», «Sí, eliminar» y «Registrar retiro» (rojo `#c9381f` en lugar de `#e8452c`), en los días con mucho gasto del calendario, en los días que aún no llegan y en los pagos ya hechos. Con los colores exactos de la referencia el texto no se lee bien (falla la prueba de accesibilidad).
- El círculo de la cuenta arriba a la derecha (del boceto) corre el reloj un poco a la izquierda.

**Para que confirmes**
- ¿Lo cobrado de «Te deben» como ingreso normal (como la referencia) está bien?
- ¿El mínimo de $50 cuando no pones ahorro está bien, o prefieres $0?
- El plan dice **«solo USD»**, pero la referencia trae selector de moneda. Lo dejé (se guarda por cuenta). ¿Lo mantienes? Si sí, el Excel debería mostrar la moneda elegida.
- ¿Te parece bien quitar «Editar» y usar borrar + «Deshacer» como la referencia?
- ¿Excel `.xlsx` solo Pro (como ahora) o también el CSV del mes como la referencia?

**Pruebas:** 160 unitarias (40 de la base de datos, con 8 nuevas del panel) y 26 de navegador en verde. Las de navegador revisan accesibilidad (axe) y que nada se salga de la pantalla a 320, 390 y 1280 px en la bienvenida, Dinero, Tabla y Ahorros. Se ajustaron 3 líneas de `pruebas/e2e/acceso.spec.ts` porque el saludo «Hola, …» del panel ahora está en el menú de la cuenta.
- La prueba de «Continuar con Google» volvió a fallar una vez con la máquina muy cargada (4 pruebas a la vez, repitiendo la tanda); sola y en las tandas siguientes pasa. Si vuelve a pasar, conviene darle más tiempo de espera.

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
