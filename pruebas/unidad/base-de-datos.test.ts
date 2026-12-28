import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  // Supabase da permisos amplios por defecto a estos roles: se imita para probar que la migración los quita.
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`);
  for (const f of (await readdir("supabase/migrations")).sort()) await db.exec(await readFile(`supabase/migrations/${f}`, "utf8"));
});
afterAll(() => db.close());
beforeEach(() => db.exec("reset role; truncate public.lista_espera, public.eventos, public.limites_peticiones"));

const registrar = async (correo: string, huella = "h1", origen: string | null = null) =>
  (await db.query<{ r: string }>("select public.registrar_en_lista_espera($1,$2,'v1',$3) r", [correo, origen, huella])).rows[0]!.r;
const contar = async (tabla: string) => (await db.query<{ n: number }>(`select count(*)::int n from public.${tabla}`)).rows[0]!.n;

describe("lista de espera", () => {
  it("guarda el correo normalizado, el origen y la versión aceptada", async () => {
    expect(await registrar("  Ana@Correo.COM ", "h1", "tiktok")).toBe("ok");
    const { rows } = await db.query("select correo, origen, version_privacidad from public.lista_espera");
    expect(rows).toEqual([{ correo: "ana@correo.com", origen: "tiktok", version_privacidad: "v1" }]);
  });
  it("un correo repetido responde igual, sin duplicar ni contar dos veces", async () => {
    await registrar("ana@correo.com");
    expect(await registrar("ANA@correo.com")).toBe("ok");
    expect([await contar("lista_espera"), await contar("eventos")]).toEqual([1, 1]);
  });
  it("limita por huella sin afectar a otras personas", async () => {
    for (let i = 0; i < 20; i++) expect(await registrar(`p${i}@correo.com`)).toBe("ok");
    expect(await registrar("p21@correo.com")).toBe("limite");
    expect(await registrar("p21@correo.com", "h2")).toBe("ok");
    expect(await contar("lista_espera")).toBe(21);
  });
  it("borra las huellas de más de 24 horas", async () => {
    await db.exec("insert into public.limites_peticiones values ('vieja', now() - interval '25 hours', 1)");
    await registrar("ana@correo.com");
    expect((await db.query("select 1 from public.limites_peticiones where clave = 'vieja'")).rows).toHaveLength(0);
  });
  it.each(["sin-arroba", "a@b", ""])("la base rechaza el correo %j", async (c) => { await expect(registrar(c)).rejects.toThrow(); });
});

describe("permisos", () => {
  const tablas = ["lista_espera", "eventos", "limites_peticiones"];

  it("todas las tablas públicas tienen RLS", async () => {
    const { rows } = await db.query<{ relname: string }>("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity");
    expect(rows).toEqual([]);
  });
  it.each(["anon", "authenticated"])("%s no puede leer, escribir ni ejecutar nada", async (rol) => {
    await registrar("ana@correo.com");
    await db.exec(`set role ${rol}`);
    for (const t of tablas) {
      await expect(db.query(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`delete from public.${t}`)).rejects.toThrow(/permission denied/);
    }
    await expect(registrar("otra@correo.com")).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.registrar_evento('visita', null, 'h')")).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.consumir_limite('x', 1, 1)")).rejects.toThrow(/permission denied/);
  });
  it("el servidor sí puede usar las funciones", async () => {
    await db.exec("set role service_role");
    expect(await registrar("ana@correo.com")).toBe("ok");
    expect((await db.query<{ r: string }>("select public.registrar_evento('visita', null, 'h') r")).rows[0]!.r).toBe("ok");
  });
});
