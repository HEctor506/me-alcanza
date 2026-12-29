import "server-only";
import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";

/** Solo para desarrollo: Postgres embebido (PGlite) con las mismas migraciones que irán a Supabase. */
export async function abrirLocal(carpeta?: string) {
  const { PGlite } = await import("@electric-sql/pglite");
  if (carpeta) await mkdir(carpeta, { recursive: true });
  const db = carpeta ? new PGlite(carpeta) : new PGlite();

  await db.exec("create table if not exists public._migraciones_locales (archivo text primary key)");
  const { rows: roles } = await db.query("select 1 from pg_roles where rolname = 'service_role'");
  if (!roles.length) await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(await readFile(path.join(process.cwd(), "supabase", "local", "auth-simulado.sql"), "utf8"));

  const dir = path.join(process.cwd(), "supabase", "migrations");
  for (const archivo of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    const { rows } = await db.query("select 1 from public._migraciones_locales where archivo = $1", [archivo]);
    if (rows.length) continue;
    const sql = await readFile(path.join(dir, archivo), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query("insert into public._migraciones_locales values ($1)", [archivo]);
    });
  }

  return async (funcion: string, argumentos: Record<string, string | null>): Promise<unknown> => {
    const nombres = Object.keys(argumentos);
    const lista = nombres.map((n, i) => `${n} => $${i + 1}`).join(", ");
    const { rows } = await db.query<{ r: unknown }>(`select public.${funcion}(${lista}) as r`, Object.values(argumentos));
    return rows[0]?.r;
  };
}
