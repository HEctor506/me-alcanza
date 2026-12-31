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
  it("un administrador sigue en Pro aunque su prueba haya vencido; los demás no", async () => {
    const [admin, otra] = [await crearUsuario(), await crearUsuario()];
    await db.exec("update public.cuentas set prueba_hasta = now() - interval '1 day'");
    await db.exec(`update public.cuentas set rol = 'admin' where id = '${admin}'`);
    await comoUsuario(admin);
    expect(await miCuenta()).toMatchObject({ rol: "admin", plan: "pro" });
    await comoUsuario(otra);
    expect(await miCuenta()).toMatchObject({ rol: "usuario", plan: "gratis" });
    await expect(db.query("update public.cuentas set rol = 'admin'")).rejects.toThrow(/permission denied/);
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

describe("dinero (fase 3)", () => {
  type Datos = { sueldo: number; meta_ahorro: number; movimientos: { id: string; fijo_id: string | null }[]; fijos: { id: string }[]; metas: { id: string }[]; aportes: unknown[] };
  const misDatos = async () => (await db.query<{ r: Datos }>("select public.mis_datos() r")).rows[0]!.r;
  const anotar = (monto = 500) => db.query("select public.guardar_movimiento(null, 'gasto', $1, 'Comida', '', '2026-12-10')", [monto]);
  const meta = async () => (await db.query<{ r: string }>("select public.crear_meta('Viaje', 5000) r")).rows[0]!.r;

  it("cada persona solo ve, cambia y borra lo suyo", async () => {
    const [ana, luis] = [await crearUsuario(), await crearUsuario()];
    await comoUsuario(ana);
    await anotar();
    await db.query("select public.guardar_fijo('Internet', 2500, 5, '2026-12-01')");
    await meta();
    const deAna = await misDatos();
    const [mov, fijo, m] = [deAna.movimientos[0]!.id, deAna.fijos[0]!.id, deAna.metas[0]!.id];

    await comoUsuario(luis);
    expect(await misDatos()).toMatchObject({ movimientos: [], fijos: [], metas: [], aportes: [] });
    await db.query("select public.guardar_movimiento($1, 'gasto', 1, 'Otros', '', '2026-12-10')", [mov]);
    await db.query("select public.pagar_fijo($1, '2026-12-10')", [fijo]);
    await db.query("select public.borrar_dato('movimiento', $1)", [mov]);
    await db.query("select public.borrar_dato('fijo', $1)", [fijo]);
    await expect(db.query("select public.aportar($1, 100, '2026-12-10')", [m])).rejects.toThrow(/no encontrada/);
    expect((await misDatos()).movimientos).toEqual([]);

    await comoUsuario(ana);
    expect(await misDatos()).toMatchObject({ movimientos: [{ id: mov, monto: 500 }], fijos: [{ id: fijo }] });
  });
  it("sin sesión o directo a las tablas no se puede nada", async () => {
    await db.exec("set role authenticated");
    await expect(misDatos()).rejects.toThrow(/sesión/);
    await expect(anotar()).rejects.toThrow(/sesión/);
    for (const t of ["ajustes", "gastos_fijos", "movimientos", "metas", "aportes_ahorro"])
      await expect(db.query(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
    await db.exec("set role anon");
    await expect(misDatos()).rejects.toThrow(/permission denied/);
  });
  it("Gratis permite una meta; Pro y administrador, varias", async () => {
    const id = await crearUsuario();
    await db.exec("update public.cuentas set prueba_hasta = now() - interval '1 day'");
    await comoUsuario(id);
    expect([await meta(), await meta()]).toEqual(["ok", "limite"]);
    await db.exec(`reset role; update public.cuentas set rol = 'admin' where id = '${id}'`);
    await comoUsuario(id);
    expect(await meta()).toBe("ok");
  });
  it("pagar un fijo crea el gasto; no se retira más de lo ahorrado; se rechazan montos inválidos", async () => {
    await comoUsuario(await crearUsuario());
    await db.query("select public.guardar_fijo('Luz', 1500, 5, '2026-12-01')");
    await db.query("select public.pagar_fijo($1, '2026-12-10')", [(await misDatos()).fijos[0]!.id]);
    expect((await misDatos()).movimientos).toMatchObject([{ monto: 1500, nota: "Luz", tipo: "gasto" }]);
    await meta();
    const m = (await misDatos()).metas[0]!.id;
    await db.query("select public.aportar($1, 100, '2026-12-10')", [m]);
    await expect(db.query("select public.aportar($1, -101, '2026-12-10')", [m])).rejects.toThrow(/retirar más/);
    await expect(anotar(0)).rejects.toThrow();
    await expect(anotar(-5)).rejects.toThrow();
    await db.query("select public.borrar_dato('meta', $1)", [m]);
    expect((await misDatos()).aportes).toEqual([]);
  });
});

describe("Pro (fase 4)", () => {
  type D = { movimientos: { monto: number; tipo: string; deuda_id: string | null; cobro_id: string | null }[]; metas: { id: string; nombre: string }[]; aportes: { id: string; monto: number }[]; deudas: { id: string }[]; cobros: { id: string; cobrado_en: string | null }[]; fijos: { id: string; nombre: string; monto: number }[] };
  const datos = async () => (await db.query<{ r: D }>("select public.mis_datos() r")).rows[0]!.r;
  const deuda = () => db.query("select public.guardar_deuda(null, 'Celular', 3000, 3, 1, 10, '2026-12-01')");
  const vencer = (id: string) => db.exec(`reset role; update public.cuentas set prueba_hasta = now() - interval '1 day' where id = '${id}'`);

  it("deudas: se crean en Pro, se pagan sin pasar del total y cuentan los pagos", async () => {
    await comoUsuario(await crearUsuario());
    await deuda();
    const id = (await datos()).deudas[0]!.id;
    const pagar = async () => (await db.query<{ r: string }>("select public.pagar_deuda($1, '2026-12-10') r", [id])).rows[0]!.r;
    expect([await pagar(), await pagar(), await pagar()]).toEqual(["ok", "ok", "pagada"]); // 3 cuotas, 1 pagada antes
    expect((await datos()).movimientos.filter((m) => m.deuda_id === id)).toHaveLength(2);
  });
  it("cobros: al cobrar se anota el ingreso y al deshacer se quita", async () => {
    await comoUsuario(await crearUsuario());
    await db.query("select public.guardar_cobro(null, 'Pedro', 2000, 'taxi', '2026-12-01')");
    const id = (await datos()).cobros[0]!.id;
    await db.query("select public.marcar_cobrado($1, true, '2026-12-15')", [id]);
    await db.query("select public.marcar_cobrado($1, true, '2026-12-15')", [id]); // dos veces no duplica
    expect((await datos()).movimientos).toMatchObject([{ tipo: "ingreso", monto: 2000, cobro_id: id }]);
    await db.query("select public.marcar_cobrado($1, false, '2026-12-15')", [id]);
    expect(await datos()).toMatchObject({ movimientos: [], cobros: [{ cobrado_en: null }] });
  });
  it("al terminar la prueba: deudas, cobros y metas extra en solo lectura; pagar cuotas y borrar sí", async () => {
    const id = await crearUsuario();
    await comoUsuario(id);
    await deuda();
    await db.query("select public.guardar_cobro(null, 'Pedro', 2000, '', '2026-12-01')");
    await db.query("select public.crear_meta('Primera', 5000)");
    await db.query("select public.crear_meta('Segunda', 5000)");
    const antes = await datos();
    const [primera, segunda] = antes.metas.map((m) => m.id);
    await vencer(id);
    await comoUsuario(id);
    await expect(deuda()).rejects.toThrow(/solo_pro/);
    await expect(db.query("select public.guardar_cobro(null, 'Ana', 1, '', '2026-12-01')")).rejects.toThrow(/solo_pro/);
    await expect(db.query("select public.marcar_cobrado($1, true, '2026-12-15')", [antes.cobros[0]!.id])).rejects.toThrow(/solo_pro/);
    await expect(db.query("select public.aportar($1, 100, '2026-12-10')", [segunda])).rejects.toThrow(/solo_pro/);
    await expect(db.query("select public.editar_meta($1, 'X', 10)", [segunda])).rejects.toThrow(/solo_pro/);
    await db.query("select public.aportar($1, 100, '2026-12-10')", [primera]);
    await db.query("select public.editar_meta($1, 'Viaje', 9000)", [primera]);
    expect((await db.query<{ r: string }>("select public.pagar_deuda($1, '2026-12-10') r", [antes.deudas[0]!.id])).rows[0]!.r).toBe("ok");
    await db.query("select public.borrar_dato('deuda', $1)", [antes.deudas[0]!.id]);
    await db.query("select public.borrar_dato('cobro', $1)", [antes.cobros[0]!.id]);
    await db.query("select public.borrar_dato('meta', $1)", [segunda]);
    expect(await datos()).toMatchObject({ deudas: [], cobros: [], metas: [{ id: primera, nombre: "Viaje" }] });
  });
  it("editar fijo, borrar un aporte sin dejar la meta en negativo, y nadie toca lo ajeno", async () => {
    const [ana, luis] = [await crearUsuario(), await crearUsuario()];
    await comoUsuario(ana);
    await db.query("select public.guardar_fijo('Luz', 1500, 5, '2026-12-01')");
    await db.query("select public.crear_meta('Viaje', 5000)");
    const d = await datos();
    await db.query("select public.editar_fijo($1, 'Luz eléctrica', 1800, 6)", [d.fijos[0]!.id]);
    await db.query("select public.aportar($1, 100, '2026-12-10')", [d.metas[0]!.id]);
    await db.query("select public.aportar($1, -80, '2026-12-11')", [d.metas[0]!.id]);
    const deposito = (await datos()).aportes.find((a) => a.monto === 100)!.id;
    await expect(db.query("select public.borrar_dato('aporte', $1)", [deposito])).rejects.toThrow(/retirar más/);
    expect((await datos()).fijos[0]).toMatchObject({ nombre: "Luz eléctrica", monto: 1800 });

    await comoUsuario(luis);
    await db.query("select public.editar_fijo($1, 'Hackeado', 1, 1)", [d.fijos[0]!.id]);
    await db.query("select public.borrar_dato('aporte', $1)", [deposito]);
    await comoUsuario(ana);
    expect((await datos()).fijos[0]!.nombre).toBe("Luz eléctrica");
    expect((await datos()).aportes).toHaveLength(2);
  });
  it("límite de 90 cambios por minuto por persona", async () => {
    await comoUsuario(await crearUsuario());
    const r: boolean[] = [];
    for (let i = 0; i < 91; i++) r.push((await db.query<{ r: boolean }>("select public.consumir_mi_limite() r")).rows[0]!.r);
    expect(r.slice(0, 90).every(Boolean)).toBe(true);
    expect(r[90]).toBe(false);
  });
  it("nadie lee las tablas nuevas directamente", async () => {
    await comoUsuario(await crearUsuario());
    for (const t of ["deudas", "cobros", "auditoria_admin"]) await expect(db.query(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.exigir_pro(gen_random_uuid())")).rejects.toThrow(/permission denied/);
  });
});

describe("panel de la referencia", () => {
  type M = { id: string; tipo: string; monto: number; categoria: string; hora: string; fecha: string; fijo_id: string | null; deuda_id: string | null; cobro_id: string | null };
  type D = {
    moneda: string; listo: boolean; sueldo: number; meta_ahorro: number; ahorro_ideal: number;
    movimientos: M[]; fijos: { id: string; categoria: string }[]; deudas: { id: string; tipo: string; cuotas: number }[];
    cobros: { id: string; cobrado_en: string | null }[]; metas: { id: string; nota: string }[]; aportes: { id: string; meta_id: string | null; monto: number; nota: string; hora: string }[];
  };
  const datos = async () => (await db.query<{ r: D }>("select public.mis_datos() r")).rows[0]!.r;
  const uno = async <T,>(sql: string, p: unknown[] = []) => (await db.query<{ r: T }>(sql, p)).rows[0]!.r;
  const vencer = (id: string) => db.exec(`reset role; update public.cuentas set prueba_hasta = now() - interval '1 day' where id = '${id}'`);

  it("ajustes por partes: moneda, ahorro ideal y bienvenida; null deja lo que había", async () => {
    await comoUsuario(await crearUsuario());
    expect(await datos()).toMatchObject({ moneda: "USD", listo: false, sueldo: 0, ahorro_ideal: 0 });
    await db.query("select public.actualizar_ajustes(60000, 5000, null, 'CRC', true)");
    await db.query("select public.actualizar_ajustes(null, null, 10000, null, null)");
    expect(await datos()).toMatchObject({ moneda: "CRC", listo: true, sueldo: 60000, meta_ahorro: 5000, ahorro_ideal: 10000 });
    await expect(db.query("select public.actualizar_ajustes(null, null, null, 'BTC', null)")).rejects.toThrow();
  });
  it("movimientos con hora; los pagos usan la categoría del fijo, «Deudas» y «Cobro de deuda»", async () => {
    await comoUsuario(await crearUsuario());
    const id = await uno<string>("select public.anotar_movimiento('gasto', 500, 'Comida', ' pan ', '2026-12-10', '08:15') r");
    const fijo = await uno<string>("select public.crear_fijo('Internet', 2500, 5, 'Servicios', '2026-12-01') r");
    const deuda = await uno<string>("select public.crear_deuda('Préstamo', 'fija', 4000, null, null, 15, '2026-12-01') r");
    const cobro = await uno<string>("select public.crear_cobro('Pedro', 2000, '', '2026-12-01') r");
    await db.query("select public.pagar_compromiso('fijo', $1, '2026-11-05', '12:00')", [fijo]);
    await db.query("select public.pagar_compromiso('deuda', $1, '2026-12-15', null)", [deuda]);
    await db.query("select public.pagar_compromiso('deuda', $1, '2027-01-15', null)", [deuda]); // fija: nunca se termina
    await db.query("select public.marcar_cobrado($1, true, '2026-12-20')", [cobro]);
    const d = await datos();
    expect(d.movimientos.find((m) => m.id === id)).toMatchObject({ hora: "08:15", fecha: "2026-12-10" });
    expect(d.movimientos.map((m) => m.categoria).sort()).toEqual(["Cobro de deuda", "Comida", "Deudas", "Deudas", "Servicios"]);
    expect(d.movimientos.every((m) => /^\d\d:\d\d$/.test(m.hora))).toBe(true);
    expect(d.deudas).toMatchObject([{ tipo: "fija", cuotas: 0 }]);
    expect(d.fijos).toMatchObject([{ categoria: "Servicios" }]);
  });
  it("una deuda en cuotas no pasa del total; las cuotas ya pagadas no pasan del total", async () => {
    await comoUsuario(await crearUsuario());
    const deuda = await uno<string>("select public.crear_deuda('Celular', 'cuotas', 3000, 2, 9, 10, '2026-12-01') r");
    await expect(db.query("select public.pagar_compromiso('deuda', $1, '2026-12-10', null)", [deuda])).rejects.toThrow(/ya está pagada/);
    await expect(db.query("select public.crear_deuda('X', 'cuotas', 3000, null, 0, 10, '2026-12-01')")).rejects.toThrow();
  });
  it("ahorro para todas las metas o para una; nunca se retira más de lo guardado", async () => {
    await comoUsuario(await crearUsuario());
    expect(await uno<string>("select public.guardar_meta(null, 'Viaje', 50000, 'diciembre') r")).toBe("ok");
    const meta = (await datos()).metas[0]!.id;
    await db.query("select public.guardar_ahorro(null, 3000, 'sueldo', '2026-12-10')");
    await db.query("select public.guardar_ahorro($1, 1000, '', '2026-12-10')", [meta]);
    await db.query("select public.guardar_ahorro($1, -3500, '', '2026-12-11')", [meta]); // lo general cuenta para la meta
    await expect(db.query("select public.guardar_ahorro($1, -600, '', '2026-12-11')", [meta])).rejects.toThrow(/retirar más/);
    await expect(db.query("select public.guardar_ahorro(null, -3001, '', '2026-12-11')")).rejects.toThrow(/retirar más/);
    const d = await datos();
    expect(d.metas[0]!.nota).toBe("diciembre");
    expect(d.aportes.find((a) => a.meta_id === null)).toMatchObject({ monto: 3000, nota: "sueldo" });
    expect(d.aportes.every((a) => /^\d\d:\d\d$/.test(a.hora))).toBe(true);
    // Al borrar la meta, lo guardado para ella pasa al fondo general.
    await db.query("select public.eliminar_dato('meta', $1)", [meta]);
    expect((await datos()).aportes.map((a) => a.meta_id)).toEqual([null, null, null]);
  });
  it("borrar devuelve lo borrado y restaurar lo vuelve a poner con sus enlaces", async () => {
    await comoUsuario(await crearUsuario());
    const fijo = await uno<string>("select public.crear_fijo('Luz', 1500, 5, 'Servicios', '2026-12-01') r");
    const pago = await uno<string>("select public.pagar_compromiso('fijo', $1, '2026-12-05', null) r", [fijo]);
    const borradoFijo = await uno<Record<string, unknown>>("select public.eliminar_dato('fijo', $1) r", [fijo]);
    expect(borradoFijo).toMatchObject({ id: fijo, nombre: "Luz", pagos: [pago] });
    expect(borradoFijo).not.toHaveProperty("usuario_id");
    expect((await datos()).movimientos[0]!.fijo_id).toBeNull();
    await db.query("select public.restaurar_dato('fijo', $1)", [borradoFijo]);
    expect((await datos()).movimientos[0]!.fijo_id).toBe(fijo);

    const borradoMov = await uno<Record<string, unknown>>("select public.eliminar_dato('movimiento', $1) r", [pago]);
    expect((await datos()).movimientos).toEqual([]);
    await db.query("select public.restaurar_dato('movimiento', $1)", [borradoMov]);
    await db.query("select public.restaurar_dato('movimiento', $1)", [borradoMov]); // dos veces no duplica
    expect((await datos()).movimientos).toMatchObject([{ id: pago, fijo_id: fijo, monto: 1500 }]);
  });
  it("restaurar no se apropia de lo ajeno ni enlaza con datos de otra persona", async () => {
    const [ana, luis] = [await crearUsuario(), await crearUsuario()];
    await comoUsuario(ana);
    const mov = await uno<string>("select public.anotar_movimiento('gasto', 500, 'Comida', '', '2026-12-10', null) r");
    const fijoAna = await uno<string>("select public.crear_fijo('Luz', 1500, 5, 'Servicios', '2026-12-01') r");
    await comoUsuario(luis);
    expect(await uno("select public.eliminar_dato('movimiento', $1) r", [mov])).toBeNull();
    await db.query("select public.restaurar_dato('movimiento', $1)", [{ id: mov, tipo: "gasto", monto: 1, categoria: "x", fecha: "2026-12-10" }]);
    await db.query("select public.restaurar_dato('movimiento', $1)", [{ tipo: "gasto", monto: 1, categoria: "x", fecha: "2026-12-10", fijo_id: fijoAna }]);
    expect((await datos()).movimientos).toMatchObject([{ monto: 1, fijo_id: null }]);
    await comoUsuario(ana);
    expect((await datos()).movimientos).toMatchObject([{ id: mov, monto: 500 }]);
  });
  it("en Gratis: deudas, cobros y metas extra siguen en solo lectura también al restaurar", async () => {
    const id = await crearUsuario();
    await comoUsuario(id);
    const deuda = await uno<string>("select public.crear_deuda('Celular', 'cuotas', 3000, 3, 0, 10, '2026-12-01') r");
    await db.query("select public.guardar_meta(null, 'Primera', 100, '')");
    await db.query("select public.guardar_meta(null, 'Segunda', 100, '')");
    const segunda = (await datos()).metas[1]!.id;
    await vencer(id);
    await comoUsuario(id);
    await expect(db.query("select public.crear_deuda('X', 'fija', 1, null, null, 1, '2026-12-01')")).rejects.toThrow(/solo_pro/);
    await expect(db.query("select public.crear_cobro('Ana', 1, '', '2026-12-01')")).rejects.toThrow(/solo_pro/);
    await expect(db.query("select public.guardar_ahorro($1, 100, '', '2026-12-10')", [segunda])).rejects.toThrow(/solo_pro/);
    await expect(db.query("select public.guardar_meta($1, 'X', 10, '')", [segunda])).rejects.toThrow(/solo_pro/);
    expect(await uno<string>("select public.guardar_meta(null, 'Tercera', 100, '') r")).toBe("limite");
    await db.query("select public.guardar_ahorro(null, 100, '', '2026-12-10')"); // el fondo general sí
    expect(await uno<string>("select public.pagar_compromiso('deuda', $1, '2026-12-10', null) r", [deuda])).toBeTruthy();
    const borrada = await uno<Record<string, unknown>>("select public.eliminar_dato('deuda', $1) r", [deuda]);
    await expect(db.query("select public.restaurar_dato('deuda', $1)", [borrada])).rejects.toThrow(/solo_pro/);
  });
  it("las funciones nuevas piden sesión y las internas no se pueden llamar", async () => {
    await db.exec("set role authenticated");
    await expect(db.query("select public.anotar_movimiento('gasto', 1, 'x', '', '2026-12-10', null)")).rejects.toThrow(/sesión/);
    await expect(db.query("select public.eliminar_dato('movimiento', gen_random_uuid())")).rejects.toThrow(/sesión/);
    await expect(db.query("select public.exigir_ahorro_cuadrado(gen_random_uuid())")).rejects.toThrow(/permission denied/);
    await db.exec("reset role; set role anon");
    await expect(db.query("select public.restaurar_dato('movimiento', '{}')")).rejects.toThrow(/permission denied/);
  });
});

describe("administración (fase 6)", () => {
  const hacerAdmin = (id: string) => db.exec(`reset role; update public.cuentas set rol = 'admin' where id = '${id}'`);

  it("solo un admin ve el resumen y la lista; nunca montos ni movimientos", async () => {
    const [admin, ana] = [await crearUsuario({ nombre: "Admin" }), await crearUsuario({ nombre: "Ana" })];
    await comoUsuario(ana);
    await db.query("select public.guardar_movimiento(null, 'gasto', 98765, 'Comida', 'secreto', '2026-12-10')");
    for (const f of ["admin_resumen()", "admin_usuarios('', 0)", "admin_auditoria()"]) await expect(db.query(`select public.${f}`)).rejects.toThrow(/Solo administradores/);
    await expect(db.query("select public.admin_extender_prueba($1, 30)", [ana])).rejects.toThrow(/Solo administradores/);

    await hacerAdmin(admin);
    await comoUsuario(admin);
    const resumen = (await db.query<{ r: Record<string, unknown> }>("select public.admin_resumen() r")).rows[0]!.r;
    expect(resumen).toMatchObject({ usuarios: 2, admins: 1, en_prueba: 1, activos_7_dias: 1 });
    const lista = (await db.query<{ r: { total: number; usuarios: Record<string, unknown>[] } }>("select public.admin_usuarios('an', 0) r")).rows[0]!.r;
    expect(lista.total).toBe(1);
    expect(lista.usuarios[0]).toMatchObject({ nombre: "Ana", plan: "pro", rol: "usuario" });
    expect(JSON.stringify([resumen, lista])).not.toMatch(/98765|secreto/);
  });
  it("extender y terminar la prueba quedan en la auditoría", async () => {
    const [admin, ana] = [await crearUsuario(), await crearUsuario()];
    await hacerAdmin(admin);
    await comoUsuario(admin);
    await db.query("select public.admin_terminar_prueba($1)", [ana]);
    await db.query("select public.admin_extender_prueba($1, 30)", [ana]);
    await expect(db.query("select public.admin_extender_prueba($1, 0)", [ana])).rejects.toThrow(/rango/);
    const audit = (await db.query<{ r: { accion: string; detalle: { dias?: number } }[] }>("select public.admin_auditoria() r")).rows[0]!.r;
    expect(audit.map((a) => a.accion)).toEqual(["extender_prueba", "terminar_prueba"]);
    await db.exec("reset role");
    const dias = (await db.query<{ d: number }>("select (extract(epoch from prueba_hasta - now()) / 86400)::float8 d from public.cuentas where id = $1", [ana])).rows[0]!.d;
    expect(dias).toBeGreaterThan(29.9);
    expect(dias).toBeLessThanOrEqual(30);
  });
});
