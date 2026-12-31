#!/usr/bin/env bash
# Copia de seguridad cifrada de la base de ¿Me alcanza? (Supabase). Pensada para correr una vez al día.
# Cómo usarla, programarla y restaurar: docs/copias-de-seguridad.md
#
# Variables (nunca las escribas en este archivo ni en el repositorio):
#   DATABASE_URL    obligatoria. Cadena de conexión de Postgres de Supabase (Connect → Session pooler).
#   COPIA_CLAVE     obligatoria. Frase para cifrar, de 20 caracteres o más. Guárdala en tu gestor de contraseñas:
#                   sin ella la copia no se puede abrir.
#   COPIA_CARPETA   opcional. Dónde dejar las copias. Por defecto ./copias
#   COPIA_DIAS      opcional. Borra las copias de esta carpeta con más días que este número. Por defecto 30.
#
# Qué guarda (dentro de un .tar cifrado con AES-256 y una clave derivada con PBKDF2):
#   esquema.sql   estructura de la app (esquema public): referencia; al restaurar se usan las migraciones.
#   datos.dump    los datos de la app (public) y las cuentas de Supabase Auth (auth.users y auth.identities).
#   LEEME.txt     fecha y versiones.
# Requiere: bash, pg_dump (de la misma versión de Postgres que Supabase o más nueva), tar, openssl y sha256sum o shasum.
set -euo pipefail
umask 077

falla() { echo "copia-de-seguridad: $*" >&2; exit 1; }

[[ -n "${DATABASE_URL:-}" ]] || falla "falta DATABASE_URL"
[[ -n "${COPIA_CLAVE:-}" ]] || falla "falta COPIA_CLAVE"
(( ${#COPIA_CLAVE} >= 20 )) || falla "COPIA_CLAVE debe tener 20 caracteres o más"
for programa in pg_dump tar openssl; do command -v "$programa" >/dev/null || falla "falta el programa $programa"; done
if command -v sha256sum >/dev/null; then suma() { sha256sum "$@"; } else suma() { shasum -a 256 "$@"; }; fi

carpeta="${COPIA_CARPETA:-./copias}"
dias="${COPIA_DIAS:-30}"
[[ "$dias" =~ ^[0-9]+$ ]] || falla "COPIA_DIAS debe ser un número"
mkdir -p "$carpeta"

fecha="$(date -u +%Y-%m-%dT%H%M%SZ)"
nombre="me-alcanza-$fecha.tar.enc"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

export PGCONNECT_TIMEOUT=20
# Nota: la cadena de conexión va en la línea de comandos de pg_dump. Corre el script en una máquina tuya o en
# GitHub Actions, no en una compartida con otras personas.

echo "Copiando la estructura…"
pg_dump --dbname="$DATABASE_URL" --schema-only --schema=public --no-owner --no-privileges --file="$tmp/esquema.sql"

echo "Copiando los datos…"
pg_dump --dbname="$DATABASE_URL" --data-only --format=custom --compress=6 \
  --table='public.*' --table='auth.users' --table='auth.identities' \
  --file="$tmp/datos.dump"

{
  echo "Copia de ¿Me alcanza? del $fecha (UTC)"
  pg_dump --version
  echo "Restaurar: docs/copias-de-seguridad.md"
} > "$tmp/LEEME.txt"

echo "Cifrando…"
tar -C "$tmp" -cf - LEEME.txt esquema.sql datos.dump \
  | openssl enc -aes-256-cbc -salt -pbkdf2 -iter 600000 -md sha256 -pass env:COPIA_CLAVE -out "$tmp/$nombre"
# La suma permite revisar antes de restaurar que el archivo llegó entero.
(cd "$tmp" && suma "$nombre" > "$nombre.sha256")
mv "$tmp/$nombre" "$tmp/$nombre.sha256" "$carpeta/"

# Borra las copias viejas de esta carpeta (solo las que creó este script).
find "$carpeta" -maxdepth 1 -type f \( -name 'me-alcanza-*.tar.enc' -o -name 'me-alcanza-*.tar.enc.sha256' \) -mtime +"$dias" -delete

echo "Listo: $carpeta/$nombre ($(wc -c < "$carpeta/$nombre" | tr -d ' ') bytes)"
