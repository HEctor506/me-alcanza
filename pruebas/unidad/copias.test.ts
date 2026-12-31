import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

// Prueba scripts/copia-de-seguridad.sh y scripts/restaurar-copia.sh con un pg_dump de mentira: nunca toca una base real.
// En Windows sin bash ni openssl se salta (la copia diaria corre en Linux: ver docs/copias-de-seguridad.md).
const hay = (p: string) => spawnSync("bash", ["-c", `command -v ${p}`]).status === 0;
const disponible = process.platform !== "win32" && ["bash", "openssl", "tar"].every(hay);

const URL_SECRETA = "postgresql://postgres:clave-super-secreta@db.ejemplo.supabase.co:5432/postgres";
const FRASE = "una frase larga de prueba 123";
let dir: string;
let falsos: string;

function correr(script: string, args: string[], env: Record<string, string | undefined>) {
  const r = spawnSync("bash", [`scripts/${script}`, ...args], {
    encoding: "utf8",
    env: { NODE_ENV: "test", PATH: `${falsos}:${process.env.PATH}`, HOME: dir, ...env },
  });
  return { codigo: r.status, salida: r.stdout + r.stderr };
}
const copiar = (env: Record<string, string | undefined> = {}) =>
  correr("copia-de-seguridad.sh", [], { DATABASE_URL: URL_SECRETA, COPIA_CLAVE: FRASE, COPIA_CARPETA: join(dir, "copias"), ...env });
const copias = () => readdirSync(join(dir, "copias")).filter((f) => f.endsWith(".tar.enc")).sort();

describe.skipIf(!disponible)("copia de seguridad cifrada", () => {
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "copias-"));
    falsos = join(dir, "bin");
    spawnSync("mkdir", ["-p", falsos]);
    // pg_dump falso: escribe en --file un texto reconocible y guarda los argumentos que recibió.
    writeFileSync(join(falsos, "pg_dump"), `#!/usr/bin/env bash
if [[ "$1" == "--version" ]]; then echo "pg_dump (PostgreSQL) 17.0"; exit 0; fi
echo "$@" >> "${dir}/argumentos.txt"
for a in "$@"; do case "$a" in --file=*) echo "DATOS-DE-PRUEBA movimientos de Ana" > "\${a#--file=}";; esac; done
`);
    chmodSync(join(falsos, "pg_dump"), 0o755);
  });

  it("sin DATABASE_URL o con una frase corta no hace nada", () => {
    expect(copiar({ DATABASE_URL: "" })).toMatchObject({ codigo: 1, salida: expect.stringContaining("falta DATABASE_URL") });
    expect(copiar({ COPIA_CLAVE: undefined })).toMatchObject({ codigo: 1, salida: expect.stringContaining("falta COPIA_CLAVE") });
    expect(copiar({ COPIA_CLAVE: "corta" })).toMatchObject({ codigo: 1, salida: expect.stringContaining("20 caracteres") });
    expect(existsSync(join(dir, "copias"))).toBe(false);
  });

  it("guarda la app y las cuentas cifradas, sin mostrar la conexión ni la frase", () => {
    const r = copiar();
    expect(r.codigo, r.salida).toBe(0);
    expect(r.salida).not.toContain("clave-super-secreta");
    expect(r.salida).not.toContain(FRASE);
    const [archivo] = copias();
    expect(archivo).toMatch(/^me-alcanza-\d{4}-\d{2}-\d{2}T\d{6}Z\.tar\.enc$/);
    expect(existsSync(join(dir, "copias", `${archivo}.sha256`))).toBe(true);
    const cifrado = readFileSync(join(dir, "copias", archivo!));
    expect(cifrado.subarray(0, 8).toString()).toBe("Salted__"); // formato de openssl enc
    expect(cifrado.toString("latin1")).not.toContain("DATOS-DE-PRUEBA");
    const argumentos = readFileSync(join(dir, "argumentos.txt"), "utf8");
    expect(argumentos).toContain("--table=public.*");
    expect(argumentos).toContain("--table=auth.users");
    expect(argumentos).toContain("--table=auth.identities");
  });

  it("se abre con la frase correcta y no con otra; detecta un archivo dañado", () => {
    const archivo = join(dir, "copias", copias()[0]!);
    const mal = correr("restaurar-copia.sh", [archivo, join(dir, "mal")], { COPIA_CLAVE: "otra frase equivocada 1234" });
    expect(mal).toMatchObject({ codigo: 1, salida: expect.stringContaining("la frase no es la correcta") });
    expect(existsSync(join(dir, "mal"))).toBe(false);

    const bien = correr("restaurar-copia.sh", [archivo, join(dir, "abierta")], { COPIA_CLAVE: FRASE });
    expect(bien.codigo, bien.salida).toBe(0);
    expect(readFileSync(join(dir, "abierta", "datos.dump"), "utf8")).toContain("DATOS-DE-PRUEBA");
    expect(readFileSync(join(dir, "abierta", "LEEME.txt"), "utf8")).toContain("17.0");

    const dañado = join(dir, "copias", "me-alcanza-dañada.tar.enc");
    const bytes = readFileSync(archivo);
    bytes[bytes.length - 20] = bytes[bytes.length - 20]! ^ 0xff;
    writeFileSync(dañado, bytes);
    writeFileSync(`${dañado}.sha256`, readFileSync(`${archivo}.sha256`, "utf8").replace(/ .*/, ` me-alcanza-dañada.tar.enc`));
    expect(correr("restaurar-copia.sh", [dañado, join(dir, "x")], { COPIA_CLAVE: FRASE }).salida).toContain("la suma no coincide");
  });

  it("borra solo las copias más viejas que COPIA_DIAS", () => {
    const vieja = join(dir, "copias", "me-alcanza-2020-01-01T000000Z.tar.enc");
    const ajena = join(dir, "copias", "otra-cosa.txt");
    writeFileSync(vieja, "x");
    writeFileSync(ajena, "x");
    const hace40Dias = new Date(Date.now() - 40 * 86_400_000);
    utimesSync(vieja, hace40Dias, hace40Dias);
    utimesSync(ajena, hace40Dias, hace40Dias);
    expect(copiar({ COPIA_DIAS: "30" }).codigo).toBe(0);
    expect(existsSync(vieja)).toBe(false);
    expect(existsSync(ajena)).toBe(true);
  });
});
