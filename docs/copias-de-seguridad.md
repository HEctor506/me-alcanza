# Copias de seguridad

El plan Free de Supabase no hace copias. Estos dos scripts hacen una copia diaria **cifrada** y la abren cuando hace falta:

- `scripts/copia-de-seguridad.sh`: copia la base, la cifra y borra las copias viejas.
- `scripts/restaurar-copia.sh`: revisa que la copia esté entera, la descifra y deja los archivos en una carpeta. No toca ninguna base.

Qué guarda cada copia: los datos de la app (todas las tablas de `public`), las cuentas de Supabase Auth (`auth.users` con las contraseñas cifradas por Supabase, y `auth.identities` para quien entra con Google) y la estructura de `public` como referencia.
No guarda la configuración de Supabase (URL, claves, proveedores, plantillas de correo): esa está en `docs/configurar-servicios.md`.

## Lo que necesitas
1. **La cadena de conexión** (`DATABASE_URL`): Supabase → botón **Connect** → **Session pooler** → copia la URI y cambia `[YOUR-PASSWORD]` por la contraseña de la base (la guardaste al crear el proyecto; si no, Project Settings → Database → Reset database password). Usa la del *Session pooler*: funciona con IPv4.
2. **Una frase para cifrar** (`COPIA_CLAVE`), de 20 caracteres o más. Genera una con
   `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`
   y guárdala en tu gestor de contraseñas. **Sin ella las copias no se pueden abrir, ni siquiera por nosotros.**
3. Linux o macOS con `bash`, `tar`, `openssl` y `pg_dump` de la **misma versión de Postgres que tu proyecto o más nueva** (Supabase → Project Settings → Infrastructure). En Windows: WSL, o la copia automática en GitHub (abajo).

Nunca pongas estas dos variables en el repositorio, en `.env.example` ni en un chat.

## Hacer una copia a mano
    export DATABASE_URL='postgresql://postgres.xxxx:CONTRASEÑA@aws-0-us-east-2.pooler.supabase.com:5432/postgres'
    export COPIA_CLAVE='tu frase'
    bash scripts/copia-de-seguridad.sh

Deja en `./copias/` un archivo `me-alcanza-FECHA.tar.enc` y su `.sha256`. Opcionales: `COPIA_CARPETA` (otra carpeta) y `COPIA_DIAS` (borra las de más días; por defecto 30).
Guarda las copias **fuera** de la computadora donde se hicieron (por ejemplo, en tu Google Drive): están cifradas.

## Copia diaria automática (GitHub Actions)
Sin probar todavía: GitHub corre el script en sus servidores todos los días y guarda la copia 30 días como "artifact" del repositorio (privado y cifrada).

1. GitHub → tu repositorio → **Settings → Secrets and variables → Actions → New repository secret**: crea `DATABASE_URL` y `COPIA_CLAVE`.
2. Crea el archivo `.github/workflows/copia-diaria.yml` con esto y súbelo:

```yaml
name: Copia diaria
on:
  schedule:
    - cron: "17 8 * * *" # 03:17 en Ecuador
  workflow_dispatch: {}
permissions:
  contents: read
jobs:
  copia:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - name: pg_dump 17
        run: |
          sudo install -d /usr/share/postgresql-common/pgdg
          sudo curl -fsSo /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
          echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt noble-pgdg main" | sudo tee /etc/apt/sources.list.d/pgdg.list
          sudo apt-get update -qq && sudo apt-get install -y -qq postgresql-client-17
          echo "/usr/lib/postgresql/17/bin" >> "$GITHUB_PATH"
      - name: Copia cifrada
        env:
          DATABASE_URL: ${{ secrets.DATABASE_URL }}
          COPIA_CLAVE: ${{ secrets.COPIA_CLAVE }}
        run: bash scripts/copia-de-seguridad.sh
      - uses: actions/upload-artifact@v4
        with:
          name: copia-${{ github.run_id }}
          path: copias/
          retention-days: 30
```

3. **Actions → Copia diaria → Run workflow** para probarla. Si falla, GitHub te avisa por correo.
4. Una vez al mes descarga la copia más reciente a tu Drive: los artifacts se borran a los 30 días.

## Restaurar una copia
Hazlo primero en un **proyecto nuevo de Supabase**, nunca encima del que está funcionando. Prueba esto una vez cada 3 meses para saber que las copias sirven.

1. Abre la copia (revisa la suma y descifra):

       COPIA_CLAVE='tu frase' bash scripts/restaurar-copia.sh copias/me-alcanza-FECHA.tar.enc

   Deja `LEEME.txt`, `esquema.sql` y `datos.dump` en `copias/me-alcanza-FECHA/`.
2. Crea un proyecto nuevo en Supabase (misma región) y, en **SQL Editor**, ejecuta todas las migraciones de `supabase/migrations/` en orden, como en `docs/configurar-servicios.md`.
   Si la base tenía algo que no está en las migraciones, `esquema.sql` muestra cómo estaba.
3. Carga los datos con la cadena de conexión del proyecto **nuevo**:

       export DESTINO='postgresql://postgres.yyyy:CONTRASEÑA@aws-0-us-east-2.pooler.supabase.com:5432/postgres'
       PGOPTIONS='-c session_replication_role=replica' pg_restore --data-only --no-owner --exit-on-error \
         --dbname="$DESTINO" copias/me-alcanza-FECHA/datos.dump

   `session_replication_role=replica` apaga los disparadores mientras se carga: si no, al cargar cada usuario la base le crearía un perfil y una cuenta nuevos (con otra prueba de 14 días) y chocarían con los de la copia.
4. Revisa en **SQL Editor** que los números coinciden con lo que esperabas:

       select (select count(*) from auth.users) usuarios, (select count(*) from public.cuentas) cuentas,
              (select count(*) from public.movimientos) movimientos, (select count(*) from public.lista_espera) lista_espera;

5. Configura el proyecto nuevo como el anterior (`docs/configurar-servicios.md`: URLs, Google, correo) y cambia en Netlify `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY` por las del proyecto nuevo.
6. Entra con una cuenta real: las contraseñas siguen sirviendo porque viajan cifradas dentro de `auth.users`. Las sesiones abiertas se pierden y todos vuelven a entrar.

Si `pg_restore` dice que falta una columna en `auth.users`, el proyecto nuevo tiene otra versión de Supabase Auth: escribe a soporte de Supabase o restaura solo `public` y pide a cada persona que se registre de nuevo (último recurso).

## Probado
- Copia, cifrado, descifrado y restauración completos contra un Postgres 16 local de prueba con las migraciones reales (31 dic 2026): mismos usuarios, cuentas, movimientos y lista de espera.
- `pruebas/unidad/copias.test.ts` revisa los scripts con un `pg_dump` falso en cada `npm test`.
- **Sin probar**: contra Supabase real y en GitHub Actions.
