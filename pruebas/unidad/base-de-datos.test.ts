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

describe("mi cuenta: cambiar el correo y la contraseña", () => {
  const consumir = async (accion: string) => (await db.query<{ r: boolean }>("select public.consumir_limite_cuenta($1) r", [accion])).rows[0]!.r;

  it("5 pedidos de cambio de correo por hora y 10 intentos de contraseña cada 15 minutos, por persona", async () => {
    const [ana, beto] = [await crearUsuario(), await crearUsuario()];
    await comoUsuario(ana);
    const correo: boolean[] = [];
    for (let i = 0; i < 6; i++) correo.push(await consumir("correo"));
    expect(correo).toEqual([true, true, true, true, true, false]);
    const contrasena: boolean[] = [];
    for (let i = 0; i < 11; i++) contrasena.push(await consumir("contrasena"));
    expect(contrasena.slice(0, 10).every(Boolean)).toBe(true);
    expect(contrasena[10]).toBe(false);
    // La cuota es de cada persona: la de Ana no frena a Beto.
    await comoUsuario(beto);
    expect(await consumir("correo")).toBe(true);
  });
  it("sin sesión o con una acción inventada no se puede", async () => {
    await expect(consumir("correo")).rejects.toThrow(/sesión|permission denied/);
    await comoUsuario(await crearUsuario());
    await expect(consumir("otra")).rejects.toThrow(/desconocida/);
    await db.exec("reset role; set role anon");
    await expect(consumir("correo")).rejects.toThrow(/permission denied/);
  });
});

describe("límite para entrar, registrarse y recuperar", () => {
  const h = (c: string) => c.repeat(40);
  const consumir = async (huella: string, correo: string | null) =>
    (await db.query<{ r: boolean }>("select public.consumir_limite_acceso($1, $2) r", [huella, correo])).rows[0]!.r;

  it("10 intentos por correo y 30 por persona cada 10 minutos", async () => {
    await db.exec("set role service_role");
    const r: boolean[] = [];
    for (let i = 0; i < 11; i++) r.push(await consumir(h("a"), h("c")));
    expect(r.slice(0, 10).every(Boolean)).toBe(true);
    expect(r[10]).toBe(false);
    // El mismo correo desde otra persona también está frenado (protege la cuenta), otro correo no.
    expect(await consumir(h("b"), h("c"))).toBe(false);
    expect(await consumir(h("b"), h("d"))).toBe(true);
    // Por persona: 30 en total, sin importar el correo.
    for (let i = 0; i < 18; i++) await consumir(h("a"), null);
    expect(await consumir(h("a"), null)).toBe(true);
    expect(await consumir(h("a"), h("e"))).toBe(false);
  });
  it("solo el servidor la usa y no acepta claves raras", async () => {
    await db.exec("set role service_role");
    await expect(consumir("no-es-huella", null)).rejects.toThrow(/inválida/);
    await expect(consumir(h("a"), "x'; drop")).rejects.toThrow(/inválida/);
    for (const rol of ["anon", "authenticated"]) {
      await db.exec(`reset role; set role ${rol}`);
      await expect(consumir(h("a"), null)).rejects.toThrow(/permission denied/);
    }
  });
});

describe("pagos con Freemius (fase 5)", () => {
  const vencer = (id: string) => db.exec(`reset role; update public.cuentas set prueba_hasta = now() - interval '1 second' where id = '${id}'`);
  const plan = async (id: string) => (await db.query<{ p: string }>("select public.plan_actual($1) p", [id])).rows[0]!.p;
  type Licencia = { licencia?: number; fsUsuario?: number; correo?: string | null; esPro?: boolean; ciclo?: string; vence?: string | null; cancelada?: boolean; renovacionCancelada?: boolean };
  const guardar = async (l: Licencia = {}) => {
    await db.exec("reset role; set role service_role");
    const r = (await db.query<{ r: string }>(
      "select public.fs_guardar_suscripcion($1, $2, $3, 99, $4, $5, $6, $7, $8, null) r",
      [l.licencia ?? 1001, l.fsUsuario ?? 501, l.correo === undefined ? "ana@correo.com" : l.correo, l.esPro ?? true, l.ciclo ?? "anual",
        l.vence === undefined ? new Date(Date.now() + 365 * 86_400_000).toISOString() : l.vence, l.cancelada ?? false, l.renovacionCancelada ?? false],
    )).rows[0]!.r;
    await db.exec("reset role");
    return r;
  };
  const crearConCorreo = async (correo: string) =>
    (await db.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [correo])).rows[0]!.id;
  beforeEach(() => db.exec("truncate public.suscripciones, public.webhook_eventos"));

  it("una suscripción vigente da Pro después de la prueba; vencida, cancelada o de otro plan no", async () => {
    const ana = await crearConCorreo("Ana@Correo.com");
    await vencer(ana);
    expect(await plan(ana)).toBe("gratis");
    expect(await guardar({ correo: " ANA@correo.com " })).toBe("ok"); // encuentra la cuenta por correo, sin importar mayúsculas
    expect(await plan(ana)).toBe("pro");

    await guardar({ renovacionCancelada: true }); // canceló la renovación: sigue en Pro hasta que vence
    expect(await plan(ana)).toBe("pro");
    await guardar({ vence: new Date(Date.now() - 86_400_000).toISOString(), renovacionCancelada: true });
    expect(await plan(ana)).toBe("gratis");
    // Renovación que falló: 3 días de gracia mientras Freemius reintenta.
    await guardar({ vence: new Date(Date.now() - 86_400_000).toISOString() });
    expect(await plan(ana)).toBe("pro");
    await guardar({ vence: new Date(Date.now() - 4 * 86_400_000).toISOString() });
    expect(await plan(ana)).toBe("gratis");
    await guardar({ cancelada: true }); // cancelada desde Freemius (reembolso): sin Pro al momento
    expect(await plan(ana)).toBe("gratis");
    await guardar({ esPro: false });
    expect(await plan(ana)).toBe("gratis");
    await guardar({ vence: null }); // pago único, no vence
    expect(await plan(ana)).toBe("pro");
    await db.exec("reset role; set role service_role; select public.fs_borrar_suscripcion(1001); reset role");
    expect(await plan(ana)).toBe("gratis");
  });

  it("encuentra a la persona por la licencia o por su usuario de Freemius aunque cambie el correo; si no, sin_usuario", async () => {
    const ana = await crearConCorreo("ana@correo.com");
    await vencer(ana);
    expect(await guardar({ correo: "nadie@correo.com" })).toBe("sin_usuario");
    expect(await guardar()).toBe("ok");
    await db.exec(`update auth.users set email = 'ana.nueva@correo.com' where id = '${ana}'`);
    // La misma licencia y una licencia nueva del mismo usuario de Freemius siguen siendo de Ana.
    expect(await guardar({ correo: "ana@correo.com" })).toBe("ok");
    expect(await guardar({ licencia: 1002, correo: "otro@correo.com" })).toBe("ok");
    const { rows } = await db.query<{ usuario_id: string }>("select distinct usuario_id from public.suscripciones");
    expect(rows).toEqual([{ usuario_id: ana }]);
  });

  it("cada aviso se procesa una vez; si falló o no encontró a la persona, se puede reintentar", async () => {
    await db.exec("set role service_role");
    const registrar = async (id: string) => (await db.query<{ r: boolean }>("select public.fs_registrar_evento($1, 'license.created', 1001) r", [id])).rows[0]!.r;
    expect(await registrar("e1")).toBe(true);
    await db.query("select public.fs_marcar_evento('e1', 'procesado')");
    expect(await registrar("e1")).toBe(false);
    expect(await registrar("e2")).toBe(true);
    await db.query("select public.fs_marcar_evento('e2', 'error')");
    expect(await registrar("e2")).toBe(true);
    await db.exec("reset role");
    expect((await db.query("select id, estado, intentos from public.webhook_eventos order by id")).rows).toEqual([
      { id: "e1", estado: "procesado", intentos: 1 }, { id: "e2", estado: "recibido", intentos: 2 },
    ]);
  });

  it("la persona solo ve su suscripción; nadie más escribe ni lee las tablas", async () => {
    const [ana, beto] = [await crearConCorreo("ana@correo.com"), await crearConCorreo("beto@correo.com")];
    await guardar({ renovacionCancelada: true });
    await comoUsuario(ana);
    const s = (await db.query<{ r: Record<string, unknown> }>("select public.mi_suscripcion() r")).rows[0]!.r;
    expect(s).toMatchObject({ licencia_id: "1001", ciclo: "anual", vigente: true, renovacion_cancelada: true });
    await comoUsuario(beto);
    expect((await db.query<{ r: unknown }>("select public.mi_suscripcion() r")).rows[0]!.r).toBeNull();
    for (const t of ["suscripciones", "webhook_eventos"]) await expect(db.query(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.fs_registrar_evento('x', 'y', 1)")).rejects.toThrow(/permission denied/);
    await expect(db.query("select public.fs_guardar_suscripcion(1, 1, 'beto@correo.com', 1, true, 'anual', null, false, false, null)")).rejects.toThrow(/permission denied/);
    await db.exec("reset role; set role anon");
    await expect(db.query("select public.mi_suscripcion()")).rejects.toThrow(/permission denied/);
  });

  it("el administrador ve cuántos pagan, sin montos", async () => {
    const [admin, ana] = [await crearConCorreo("admin@correo.com"), await crearConCorreo("ana@correo.com")];
    await vencer(ana);
    await guardar();
    await db.exec(`update public.cuentas set rol = 'admin' where id = '${admin}'`);
    await comoUsuario(admin);
    const r = (await db.query<{ r: Record<string, unknown> }>("select public.admin_resumen() r")).rows[0]!.r;
    expect(r).toMatchObject({ pagando: 1, gratis: 0, en_prueba: 0 });
    const u = (await db.query<{ r: { usuarios: Record<string, unknown>[] } }>("select public.admin_usuarios('ana', 0) r")).rows[0]!.r;
    expect(u.usuarios[0]).toMatchObject({ plan: "pro", pagando: true });
  });
});
