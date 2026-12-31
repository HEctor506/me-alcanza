// Un Supabase de mentira para las pruebas de navegador: imita lo que la app usa de Auth (GoTrue) y de la API REST.
// La base es real: Postgres embebido (PGlite) con las mismas migraciones que Supabase, así el disparador que crea
// la cuenta, las funciones y los permisos son los de verdad. Los correos no se envían: se guardan y las pruebas
// los leen en GET /_pruebas/correos?correo=...
//
// Uso: node pruebas/e2e/supabase-falso.mjs <puerto>
import { PGlite } from "@electric-sql/pglite";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";

const PUERTO = Number(process.argv[2] ?? 4311);
const SECRETO_JWT = "secreto-solo-para-pruebas";
const CLAVE_SECRETA = "sb_secret_de_pruebas";

// ---------- Base de datos ----------
const db = new PGlite();
await db.exec("create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon, authenticated, service_role;");
await db.exec(await readFile("supabase/local/auth-simulado.sql", "utf8"));
for (const f of (await readdir("supabase/migrations")).sort()) await db.exec(await readFile(`supabase/migrations/${f}`, "utf8"));

/** Ejecuta una función como lo haría PostgREST: con el rol y el usuario del JWT. */
async function rpc(funcion, argumentos, rol, sub) {
  if (!/^[a-z_]+$/.test(funcion)) throw Object.assign(new Error("función inválida"), { code: "PGRST202" });
  const nombres = Object.keys(argumentos);
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${rol}`);
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [sub ?? ""]);
    const lista = nombres.map((n, i) => `${n} => $${i + 1}`).join(", ");
    const { rows } = await tx.query(`select public.${funcion}(${lista}) as r`, Object.values(argumentos));
    const r = rows[0]?.r;
    return r === undefined || r === "" ? null : r; // las funciones void devuelven null, como PostgREST
  });
}

// ---------- Auth ----------
const usuarios = new Map(); // id → { id, email, password, confirmado, meta, proveedores, creado, cambio? }
const enlaces = new Map(); // token_hash → { id, tipo, lado? }
const sesiones = new Map(); // refresh_token → { id, sesion }
const sesionesVivas = new Set();
const codigos = new Map(); // código de Google → { id, reto }
const correos = []; // { correo, tipo, enlace }
let colaGoogle = Promise.resolve();

const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const ahora = () => Math.floor(Date.now() / 1000);

function firmar(payload) {
  const cuerpo = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}`;
  return `${cuerpo}.${createHmac("sha256", SECRETO_JWT).update(cuerpo).digest("base64url")}`;
}
function verificar(token) {
  const [h, p, f] = String(token ?? "").split(".");
  if (!f || createHmac("sha256", SECRETO_JWT).update(`${h}.${p}`).digest("base64url") !== f) return null;
  const datos = JSON.parse(Buffer.from(p, "base64url").toString());
  return datos.exp > ahora() && sesionesVivas.has(datos.session_id) && usuarios.has(datos.sub) ? datos : null;
}

function comoUsuario(u) {
  const fecha = new Date(u.creado).toISOString();
  return {
    id: u.id, aud: "authenticated", role: "authenticated", email: u.email, phone: "",
    email_confirmed_at: u.confirmado ? fecha : null, confirmed_at: u.confirmado ? fecha : null,
    app_metadata: { provider: u.proveedores[0], providers: u.proveedores }, user_metadata: u.meta,
    identities: u.proveedores.map((p) => ({ identity_id: randomUUID(), id: u.id, user_id: u.id, provider: p, identity_data: { sub: u.id, email: u.email }, email: u.email, created_at: fecha, updated_at: fecha, last_sign_in_at: fecha })),
    created_at: fecha, updated_at: fecha, is_anonymous: false,
    ...(u.cambio ? { new_email: u.cambio.email, email_change_sent_at: new Date(u.cambio.enviado).toISOString() } : {}),
  };
}

function nuevaSesion(u) {
  const session_id = randomUUID();
  sesionesVivas.add(session_id);
  const refresh_token = randomBytes(16).toString("hex");
  const access_token = firmar({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", session_id, iat: ahora(), exp: ahora() + 3600 });
  sesiones.set(refresh_token, { id: u.id, session_id });
  return { access_token, token_type: "bearer", expires_in: 3600, expires_at: ahora() + 3600, refresh_token, user: comoUsuario(u) };
}

async function crearUsuario(email, password, meta, proveedor, confirmado) {
  const u = { id: randomUUID(), email, password, confirmado, meta: meta ?? {}, proveedores: [proveedor], creado: Date.now() };
  // Como en Supabase: insertar en auth.users dispara la creación del perfil y la cuenta.
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [u.id, email, JSON.stringify(u.meta)]);
  usuarios.set(u.id, u);
  return u;
}

// Como las plantillas propias (supabase/plantillas/): el enlace lleva token_hash y type a la dirección de regreso.
function enviarCorreo(u, tipo, redirect, { a = u.email, lado } = {}) {
  const token = "pkce_" + randomBytes(12).toString("hex");
  enlaces.set(token, { id: u.id, tipo, lado });
  const enlace = new URL(redirect || "http://localhost");
  enlace.searchParams.set("token_hash", token);
  enlace.searchParams.set("type", tipo === "signup" ? "email" : tipo);
  correos.push({ correo: a, tipo, enlace: enlace.toString() });
}

const buscarPorCorreo = (email) => [...usuarios.values()].find((u) => u.email === String(email ?? "").toLowerCase());
const error = (estado, code, msg) => ({ estado, cuerpo: { code, error_code: code, msg, message: msg } });

async function auth(metodo, ruta, query, cuerpo, cabeceras) {
  const jwt = verificar((cabeceras.authorization ?? "").replace(/^Bearer /, ""));

  if (metodo === "GET" && ruta === "/settings") return { estado: 200, cuerpo: { external: { email: true, google: true }, mailer_autoconfirm: false } };

  if (metodo === "POST" && ruta === "/signup") {
    const email = String(cuerpo.email).toLowerCase();
    if (String(cuerpo.password).length < 8) return error(422, "weak_password", "Password should be at least 8 characters.");
    const existente = buscarPorCorreo(email);
    // Supabase no revela si el correo ya existe: responde con un usuario sin identidades.
    if (existente) return { estado: 200, cuerpo: { ...comoUsuario(existente), id: randomUUID(), identities: [] } };
    const u = await crearUsuario(email, cuerpo.password, cuerpo.data, "email", false);
    enviarCorreo(u, "signup", query.get("redirect_to"));
    return { estado: 200, cuerpo: comoUsuario(u) };
  }

  if (metodo === "POST" && ruta === "/verify") {
    const e = enlaces.get(cuerpo.token_hash);
    if (!e) return error(403, "otp_expired", "Email link is invalid or has expired");
    enlaces.delete(cuerpo.token_hash);
    const u = usuarios.get(e.id);
    if (!u) return error(403, "otp_expired", "Email link is invalid or has expired");
    if (e.tipo === "email_change") {
      // "Secure email change" (lo que trae Supabase de fábrica): hay que confirmar en el correo actual y en el nuevo.
      if (!u.cambio || u.cambio.email !== e.lado?.email) return error(403, "otp_expired", "Email link is invalid or has expired");
      u.cambio.confirmados.add(e.lado.de);
      if (u.cambio.confirmados.size < 2) return { estado: 200, cuerpo: { msg: "Confirmation link accepted. Please proceed to confirm link sent to the other email", code: 200 } };
      u.email = u.cambio.email;
      u.cambio = undefined;
      await db.query("update auth.users set email = $1 where id = $2", [u.email, u.id]);
    }
    u.confirmado = true;
    return { estado: 200, cuerpo: nuevaSesion(u) };
  }

  if (metodo === "POST" && ruta === "/token") {
    const tipo = query.get("grant_type");
    if (tipo === "password") {
      const u = buscarPorCorreo(cuerpo.email);
      if (!u || u.password !== cuerpo.password) return error(400, "invalid_credentials", "Invalid login credentials");
      if (!u.confirmado) return error(400, "email_not_confirmed", "Email not confirmed");
      return { estado: 200, cuerpo: nuevaSesion(u) };
    }
    if (tipo === "refresh_token") {
      const s = sesiones.get(cuerpo.refresh_token);
      if (!s || !usuarios.has(s.id)) return error(400, "refresh_token_not_found", "Invalid Refresh Token");
      sesiones.delete(cuerpo.refresh_token);
      return { estado: 200, cuerpo: nuevaSesion(usuarios.get(s.id)) };
    }
    if (tipo === "pkce") {
      const c = codigos.get(cuerpo.auth_code);
      codigos.delete(cuerpo.auth_code);
      const reto = createHash("sha256").update(String(cuerpo.code_verifier ?? "")).digest("base64url");
      if (!c || c.reto !== reto) return error(400, "bad_code_verifier", "code challenge does not match");
      return { estado: 200, cuerpo: nuevaSesion(usuarios.get(c.id)) };
    }
  }

  // "Google": sin pantalla intermedia, entra directo como google@correo.com y vuelve con un código.
  if (metodo === "GET" && ruta === "/authorize") {
    const email = "google@correo.com";
    // En serie: dos inicios con Google al mismo tiempo no deben crear el mismo usuario dos veces.
    const u = await (colaGoogle = colaGoogle.then(async () =>
      buscarPorCorreo(email) ?? (await crearUsuario(email, null, { full_name: "Gabriela Google", email_verified: true }, "google", true))));
    const codigo = randomUUID();
    codigos.set(codigo, { id: u.id, reto: query.get("code_challenge") });
    const destino = new URL(query.get("redirect_to"));
    destino.searchParams.set("code", codigo);
    return { estado: 302, cabeceras: { location: destino.toString() } };
  }

  if (ruta === "/user") {
    if (!jwt) return error(401, "bad_jwt", "invalid JWT");
    const u = usuarios.get(jwt.sub);
    if (metodo === "PUT" && cuerpo.password) {
      if (cuerpo.password === u.password) return error(422, "same_password", "New password should be different from the old password.");
      u.password = cuerpo.password;
      if (!u.proveedores.includes("email")) u.proveedores.push("email");
    }
    if (metodo === "PUT" && cuerpo.email) {
      const nuevo = String(cuerpo.email).toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nuevo)) return error(400, "email_address_invalid", "Email address is invalid");
      if (buscarPorCorreo(nuevo)) return error(422, "email_exists", "A user with this email address has already been registered");
      // Como Supabase: un pedido nuevo reemplaza al anterior y sus enlaces dejan de servir.
      if (nuevo !== u.email) {
        u.cambio = { email: nuevo, enviado: Date.now(), confirmados: new Set() };
        const redirect = query.get("redirect_to");
        enviarCorreo(u, "email_change", redirect, { a: u.email, lado: { email: nuevo, de: "actual" } });
        enviarCorreo(u, "email_change", redirect, { a: nuevo, lado: { email: nuevo, de: "nuevo" } });
      }
    }
    return { estado: 200, cuerpo: comoUsuario(u) };
  }

  if (metodo === "POST" && ruta === "/logout") {
    if (jwt) {
      if (query.get("scope") === "global") for (const [r, s] of sesiones) if (s.id === jwt.sub) { sesionesVivas.delete(s.session_id); sesiones.delete(r); }
      sesionesVivas.delete(jwt.session_id);
    }
    return { estado: 204 };
  }

  if (metodo === "POST" && ruta === "/recover") {
    const u = buscarPorCorreo(cuerpo.email);
    if (u) enviarCorreo(u, "recovery", query.get("redirect_to"));
    return { estado: 200, cuerpo: {} };
  }

  if (metodo === "POST" && ruta === "/resend") {
    const u = buscarPorCorreo(cuerpo.email);
    if (u && !u.confirmado) enviarCorreo(u, "signup", query.get("redirect_to"));
    return { estado: 200, cuerpo: {} };
  }

  const admin = ruta.match(/^\/admin\/users\/([0-9a-f-]{36})$/);
  if (admin) {
    if (cabeceras.authorization !== `Bearer ${CLAVE_SECRETA}`) return error(401, "no_authorization", "Admin only");
    const u = usuarios.get(admin[1]);
    if (!u) return error(404, "user_not_found", "User not found");
    if (metodo === "GET") return { estado: 200, cuerpo: comoUsuario(u) };
    if (metodo === "DELETE") {
      await db.query("delete from auth.users where id = $1", [u.id]);
      usuarios.delete(u.id);
      return { estado: 200, cuerpo: {} };
    }
  }
  return error(404, "not_found", `${metodo} ${ruta} no existe en el Supabase falso`);
}

// ---------- Freemius (pagos) ----------
// Imita lo que la app usa de Freemius: la página de pago, la API de licencias y los avisos firmados.
// La página de pago "cobra" al instante, manda el aviso license.created a la app y vuelve a /pro/listo con la firma.
const FS = {
  secreto: process.env.FREEMIUS_SECRET_KEY ?? "",
  token: process.env.FREEMIUS_API_TOKEN ?? "",
  app: process.env.FREEMIUS_APP ?? "http://localhost:4310",
};
const fsUsuarios = new Map(); // id → { id, email }
const fsLicencias = new Map(); // id → licencia
let fsSiguiente = 1000;
const fechaFs = (ms) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
const firmaFs = (texto) => createHmac("sha256", FS.secreto).update(texto).digest("hex");

async function avisoFs(tipo, licencia, { firmaMala = false, id = `ev_${++fsSiguiente}` } = {}) {
  const cuerpo = JSON.stringify({ id, type: tipo, plugin_id: "1234", created: fechaFs(Date.now()), objects: { license: { id: String(licencia) } } });
  const r = await fetch(`${FS.app}/api/freemius/webhook`, {
    method: "POST", body: cuerpo,
    headers: { "Content-Type": "application/json", "x-signature": firmaMala ? firmaFs(cuerpo + "x") : firmaFs(cuerpo) },
  });
  return { estado: r.status, cuerpo: await r.json().catch(() => null) };
}

async function freemius(metodo, ruta, query, cabeceras) {
  const pago = ruta.match(/^\/checkout\/product\/(\d+)\/plan\/(\d+)\/currency\/usd\/$/);
  if (metodo === "GET" && pago) {
    const email = String(query.get("user_email") ?? "").toLowerCase();
    if (!email || query.get("readonly_user") !== "true") return error(400, "checkout", "falta el correo");
    if (query.get("sandbox") && !/^[0-9a-f]{32}$/.test(query.get("sandbox"))) return error(400, "checkout", "sandbox inválido");
    const usuario = [...fsUsuarios.values()].find((u) => u.email === email) ?? { id: String(++fsSiguiente), email };
    fsUsuarios.set(usuario.id, usuario);
    const anual = query.get("billing_cycle") === "annual";
    const id = String(++fsSiguiente);
    const vence = Date.now() + (anual ? 365 : 31) * 86_400_000;
    fsLicencias.set(id, {
      id, user_id: usuario.id, plan_id: pago[2], pricing_id: "77", expiration: fechaFs(vence), is_cancelled: false,
      environment: query.get("sandbox") ? 1 : 0,
      subscription: { id: String(++fsSiguiente), billing_cycle: anual ? 12 : 1, canceled_at: null, next_payment: fechaFs(vence) },
    });
    // Correos con "sinaviso" prueban el regreso sin que llegue el aviso antes.
    if (!email.includes("sinaviso")) await avisoFs("license.created", id);
    let destino = `${FS.app}/pro/listo?user_id=${usuario.id}&plan_id=${pago[2]}&email=${encodeURIComponent(email)}&license_id=${id}` +
      `&billing_cycle=${anual ? 12 : 1}&action=purchase`;
    destino += `&signature=${email.includes("firmamala") ? "0".repeat(64) : firmaFs(destino)}`;
    return { estado: 302, cabeceras: { location: destino } };
  }

  const api = ruta.match(/^\/v1\/products\/\d+\/(licenses|users)\/(\d+)(\/subscription)?\.json$/);
  if (api) {
    if (cabeceras.authorization !== `Bearer ${FS.token}`) return error(401, "unauthorized", "token");
    const [, tipo, id, sub] = api;
    if (tipo === "users") return fsUsuarios.has(id) ? { estado: 200, cuerpo: fsUsuarios.get(id) } : error(404, "not_found", "user");
    const l = fsLicencias.get(id);
    if (!l) return error(404, "not_found", "license");
    if (!sub) return { estado: 200, cuerpo: { ...l, subscription: undefined } };
    if (!l.subscription) return error(404, "not_found", "subscription");
    if (metodo === "DELETE") {
      l.subscription.canceled_at = fechaFs(Date.now());
      l.subscription.next_payment = null;
      setTimeout(() => avisoFs("subscription.cancelled", id), 50);
    }
    return { estado: 200, cuerpo: { ...l.subscription, license_id: id } };
  }
  return error(404, "not_found", `${metodo} ${ruta} no existe en el Freemius falso`);
}

// ---------- Servidor ----------
createServer((req, res) => {
  let texto = "";
  req.on("data", (d) => (texto += d)).on("end", async () => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    let r;
    try {
      const cuerpo = texto ? JSON.parse(texto) : {};
      if (url.pathname.startsWith("/auth/v1/")) {
        r = await auth(req.method, url.pathname.slice("/auth/v1".length), url.searchParams, cuerpo, req.headers);
      } else if (req.method === "POST" && url.pathname.startsWith("/rest/v1/rpc/")) {
        const jwt = verificar((req.headers.authorization ?? "").replace(/^Bearer /, ""));
        const secreta = req.headers.apikey === CLAVE_SECRETA;
        const rol = jwt ? "authenticated" : secreta ? "service_role" : "anon";
        r = { estado: 200, cuerpo: await rpc(url.pathname.slice("/rest/v1/rpc/".length), cuerpo, rol, jwt?.sub) };
      } else if (url.pathname === "/_pruebas/cuenta" && req.method === "POST") {
        // Solo pruebas: { correo, rol?: "admin", vencer?: true } cambia el rol o termina la prueba de Pro.
        const u = buscarPorCorreo(cuerpo.correo);
        if (!u) r = error(404, "user_not_found", "No existe");
        else {
          if (cuerpo.rol) await db.query("update public.cuentas set rol = $1 where id = $2", [cuerpo.rol, u.id]);
          if (cuerpo.vencer) await db.query("update public.cuentas set prueba_hasta = now() - interval '1 second' where id = $1", [u.id]);
          r = { estado: 200, cuerpo: { ok: true } };
        }
      } else if (url.pathname.startsWith("/freemius/")) {
        r = await freemius(req.method, url.pathname.slice("/freemius".length), url.searchParams, req.headers);
      } else if (url.pathname === "/_pruebas/freemius" && req.method === "POST") {
        // Solo pruebas: { correo } devuelve sus licencias; { licencia, vencer|cancelar|plan, aviso?, firmaMala?, id? } la cambia y avisa.
        if (cuerpo.correo) {
          const u = [...fsUsuarios.values()].find((x) => x.email === cuerpo.correo);
          r = { estado: 200, cuerpo: [...fsLicencias.values()].filter((l) => l.user_id === u?.id).map((l) => l.id) };
        } else {
          const l = fsLicencias.get(String(cuerpo.licencia));
          if (l && cuerpo.vencer) l.expiration = fechaFs(Date.now() - 5 * 86_400_000);
          if (l && cuerpo.cancelar) l.is_cancelled = true;
          if (l && cuerpo.plan) l.plan_id = String(cuerpo.plan);
          if (l && cuerpo.borrar) fsLicencias.delete(l.id);
          r = cuerpo.aviso ? { estado: 200, cuerpo: await avisoFs(cuerpo.aviso, cuerpo.licencia, cuerpo) } : { estado: 200, cuerpo: { ok: Boolean(l) } };
        }
      } else if (url.pathname === "/_pruebas/correos") {
        r = { estado: 200, cuerpo: correos.filter((c) => c.correo === url.searchParams.get("correo")) };
      } else {
        r = error(404, "not_found", "Ruta desconocida");
      }
    } catch (e) {
      r = { estado: 400, cuerpo: { code: e.code ?? "error", message: e.message } };
    }
    res.writeHead(r.estado, { "Content-Type": "application/json", "X-Supabase-Api-Version": "2024-01-01", ...r.cabeceras });
    res.end(r.cuerpo === undefined || r.estado === 204 ? undefined : JSON.stringify(r.cuerpo));
  });
}).listen(PUERTO, "127.0.0.1", () => console.log(`Supabase falso en http://127.0.0.1:${PUERTO}`));
