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
  await db.exec(await readFile("supabase/local/auth-simulado.sql", "utf8"));
  for (const f of (await readdir("supabase/migrations")).sort()) await db.exec(await readFile(`supabase/migrations/${f}`, "utf8"));
});
afterAll(() => db.close());
beforeEach(() => db.exec("reset role; select set_config('request.jwt.claim.sub', '', false); truncate public.lista_espera, public.eventos, public.limites_peticiones, auth.users cascade"));

/** Crea un usuario como lo haría Supabase Auth y devuelve su id. */
const crearUsuario = async (meta: object = {}) =>
  (await db.query<{ id: string }>("insert into auth.users (email, raw_user_meta_data) values ('a@b.co', $1) returning id", [JSON.stringify(meta)])).rows[0]!.id;
/** Actúa como la persona con sesión, igual que PostgREST: rol authenticated y su id en el JWT. */
const comoUsuario = (id: string) => db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id}', false);`);
const miCuenta = async () => (await db.query<{ r: Record<string, unknown> | null }>("select public.mi_cuenta() r")).rows[0]!.r;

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

describe("cuentas (fase 2)", () => {
  it("al registrarse crea perfil, cuenta con 14 días de Pro y el consentimiento del formulario", async () => {
    const id = await crearUsuario({ nombre: "  Ana\n María  ", mayor_de_edad: true, version_privacidad: "v2" });
    await comoUsuario(id);
    const c = (await miCuenta())!;
    expect(c).toMatchObject({ nombre: "Ana María", rol: "usuario", plan: "pro", privacidad: "v2" });
    const dias = (new Date(c.prueba_hasta as string).getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(13.99);
    expect(dias).toBeLessThanOrEqual(14);
  });
  it("con Google toma el nombre del perfil y pide el consentimiento después", async () => {
    const id = await crearUsuario({ full_name: "Luis Pérez", email_verified: true });
    await comoUsuario(id);
    expect(await miCuenta()).toMatchObject({ nombre: "Luis Pérez", privacidad: null });
    await db.query("select public.aceptar_privacidad('v2')");
    await db.query("select public.aceptar_privacidad('v2')"); // aceptar dos veces no falla
    expect(await miCuenta()).toMatchObject({ privacidad: "v2" });
  });
  it("un consentimiento sin la casilla de edad no se guarda", async () => {
    const id = await crearUsuario({ mayor_de_edad: false, version_privacidad: "v2" });
    await comoUsuario(id);
    expect(await miCuenta()).toMatchObject({ privacidad: null, nombre: null });
  });
  it("cuando vence la prueba pasa a Gratis", async () => {
    const id = await crearUsuario();
    await db.exec(`update public.cuentas set prueba_hasta = now() - interval '1 second' where id = '${id}'`);
    await comoUsuario(id);
    expect(await miCuenta()).toMatchObject({ plan: "gratis" });
  });
  it("cambia el nombre limpiándolo y nunca toca el de otra persona", async () => {
    const [ana, luis] = [await crearUsuario({ nombre: "Ana" }), await crearUsuario({ nombre: "Luis" })];
    await comoUsuario(ana);
    await db.query("select public.actualizar_nombre($1)", ["  " + "x".repeat(80)]);
    expect((await miCuenta())!.nombre).toBe("x".repeat(60));
    await db.query("select public.actualizar_nombre('')");
    expect((await miCuenta())!.nombre).toBeNull();
    await comoUsuario(luis);
    expect((await miCuenta())!.nombre).toBe("Luis");
  });
  it("sin sesión no hay cuenta ni se puede aceptar o editar nada", async () => {
    await crearUsuario();
    await db.exec("set role authenticated");
    expect(await miCuenta()).toBeNull();
    await expect(db.query("select public.aceptar_privacidad('v2')")).rejects.toThrow(/sesión/);
    await expect(db.query("select public.actualizar_nombre('x')")).rejects.toThrow(/sesión/);
    await db.exec("reset role; set role anon");
    await expect(miCuenta()).rejects.toThrow(/permission denied/);
  });
  it("nadie lee ni escribe las tablas directamente, ni se regala Pro", async () => {
    const id = await crearUsuario();
    await comoUsuario(id);
    for (const t of ["perfiles", "cuentas", "consentimientos"]) {
      await expect(db.query(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`delete from public.${t}`)).rejects.toThrow(/permission denied/);
    }
    await expect(db.query("update public.cuentas set prueba_hasta = now() + interval '10 years'")).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.plan_actual($1)", [id])).rejects.toThrow(/permission denied/);
    await expect(db.query("insert into auth.users (email) values ('x@y.co')")).rejects.toThrow(/permission denied/);
  });
  it("al eliminar el usuario se borra todo lo suyo", async () => {
    const id = await crearUsuario({ mayor_de_edad: true, version_privacidad: "v2" });
    await db.query("delete from auth.users where id = $1", [id]);
    for (const t of ["perfiles", "cuentas", "consentimientos"]) expect(await contar(t)).toBe(0);
  });
});
