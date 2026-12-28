# Configurar los servicios (fase 1)

Nada está conectado. Haz estos pasos cuando quieras publicar. Los nombres de los botones pueden cambiar un poco.

## 0. Antes de empezar
1. En `src/config/sitio.ts` pon tu nombre completo en `responsable`.
2. Haz revisar `/privacidad` por un abogado y cambia `revisadaPorAbogado` a `true`.
3. `npm test`, `npm run build` y `npm run test:e2e` deben pasar.

## 1. Supabase
1. Crea un proyecto en supabase.com (plan Free). Anota la región: aparece en la política de privacidad si el abogado la pide.
2. SQL Editor: pega y ejecuta `supabase/migrations/20261228000100_fase1_lista_espera.sql` una sola vez.
3. Comprueba en Table Editor que las tres tablas muestran RLS activado.
4. Project Settings → Data API: copia la URL (`SUPABASE_URL`).
5. Project Settings → API Keys: copia la clave **secret** (`SUPABASE_SECRET_KEY`). No la pegues en el código ni en chats.

El plan Free pausa el proyecto tras una semana sin actividad y no hace copias. Revisa el panel cada semana y exporta `lista_espera` a CSV. La copia diaria cifrada automática se construye en la fase de lanzamiento.

## 2. GitHub
1. Crea un repositorio **privado**.
2. En la carpeta del proyecto: `git init -b main`, `git add .`, `git status` (no debe aparecer `.env.local`), `git commit -m "Fase 1"`.
3. `git remote add origin <url>` y `git push -u origin main`.

La carpeta `Referencia/` se subiría también. Si no la quieres en el repositorio, agrégala a `.gitignore`.

## 3. Netlify
1. Add new project → Import from Git → elige el repositorio. `netlify.toml` ya trae la configuración.
2. Environment variables: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `HUELLA_SECRETA` y `NEXT_PUBLIC_SITE_URL`. **No** pongas `ALMACEN_LOCAL`.
3. Genera `HUELLA_SECRETA` con: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
4. Publica y prueba: registra un correo tuyo y búscalo en Supabase → `lista_espera`. Luego bórralo.

Cada publicación gasta créditos del plan gratis: prueba en local antes de subir cambios.

## 4. Dominio (cuando lo tengas)
1. Cómpralo en Cloudflare Registrar.
2. En Netlify → Domain management, agrégalo y crea en Cloudflare los registros DNS que indique (en modo "DNS only").
3. Cambia `NEXT_PUBLIC_SITE_URL` a `https://tudominio` y vuelve a publicar. Desde ese momento Google puede indexar el sitio.

Sin `NEXT_PUBLIC_SITE_URL`, el sitio pide no ser indexado.

## Más adelante
Google OAuth (fase 2), Freemius (fase 5), correos y Sentry (fases 6 y 7) se documentan al construirlos.

## Atender una solicitud de datos (plazo: 15 días)
- Ver: `select * from lista_espera where correo = 'x@y.com';`
- Borrar: `delete from lista_espera where correo = 'x@y.com';`

## Métricas de la landing
`select nombre, origen, count(*) from eventos group by 1, 2 order by 1, 3 desc;`
