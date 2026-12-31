#!/usr/bin/env bash
# Abre una copia hecha por scripts/copia-de-seguridad.sh: revisa la suma, descifra y deja los archivos en una carpeta.
# No toca ninguna base de datos: los pasos para cargarla están en docs/copias-de-seguridad.md
#
# Uso:  COPIA_CLAVE='tu frase' scripts/restaurar-copia.sh copias/me-alcanza-AAAA-MM-DDTHHMMSSZ.tar.enc [carpeta-destino]
set -euo pipefail
umask 077

falla() { echo "restaurar-copia: $*" >&2; exit 1; }

archivo="${1:-}"
[[ -n "$archivo" && -f "$archivo" ]] || falla "indica el archivo .tar.enc que quieres abrir"
[[ -n "${COPIA_CLAVE:-}" ]] || falla "falta COPIA_CLAVE"
destino="${2:-${archivo%.tar.enc}}"
[[ ! -e "$destino" ]] || falla "ya existe $destino: elige otra carpeta de destino"
for programa in tar openssl; do command -v "$programa" >/dev/null || falla "falta el programa $programa"; done
if command -v sha256sum >/dev/null; then suma() { sha256sum "$@"; } else suma() { shasum -a 256 "$@"; }; fi

if [[ -f "$archivo.sha256" ]]; then
  (cd "$(dirname "$archivo")" && suma -c "$(basename "$archivo").sha256" >/dev/null) || falla "la suma no coincide: el archivo está dañado o incompleto"
else
  echo "Aviso: no hay $archivo.sha256; no se puede revisar que el archivo esté entero." >&2
fi

mkdir -p "$destino"
if ! openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -pass env:COPIA_CLAVE -in "$archivo" 2>/dev/null | tar -C "$destino" -xf - 2>/dev/null; then
  rm -rf "$destino"
  falla "no se pudo abrir: la frase no es la correcta o el archivo está dañado"
fi
for f in LEEME.txt esquema.sql datos.dump; do [[ -s "$destino/$f" ]] || { rm -rf "$destino"; falla "a la copia le falta $f"; }; done

echo "Listo: archivos en $destino"
cat "$destino/LEEME.txt"
