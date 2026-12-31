import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { configAcceso, esDeEntrada, esPrivada, INICIO_CON_SESION } from "@/lib/acceso/rutas";
import { cspConNonce, nuevoNonce } from "@/lib/seguridad/cabeceras";

/**
 * Renueva la sesión antes de mostrar una página de la cuenta. Supabase cambia el token cada hora y el
 * nuevo solo se puede guardar aquí: los Server Components no escriben cookies.
 * También redirige: sin sesión a /entrar; con sesión, /entrar y /registro van al panel.
 * Cada página privada vuelve a comprobar la sesión: esto es una comodidad, no la única protección.
 */
export async function proxy(req: NextRequest) {
  // CSP con nonce: Next lee la cabecera de la petición y marca sus scripts con ese nonce (ver src/lib/seguridad/cabeceras.ts).
  const csp = cspConNonce(nuevoNonce());
  req.headers.set("Content-Security-Policy", csp);
  const seguir = () => {
    const r = NextResponse.next({ request: req });
    r.headers.set("Content-Security-Policy", csp);
    return r;
  };

  const config = configAcceso();
  if (!config || !conSesionEnJuego(req.nextUrl.pathname)) return seguir();

  let res = seguir();
  const supabase = createServerClient(config.url, config.clave, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll(lista, cabeceras) {
        for (const { name, value } of lista) req.cookies.set(name, value);
        res = seguir();
        for (const { name, value, options } of lista) res.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(cabeceras ?? {})) res.headers.set(k, v);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const conSesion = Boolean(data?.claims?.sub);
  const { pathname, search } = req.nextUrl;

  const ir = (destino: string) => {
    const r = NextResponse.redirect(new URL(destino, req.url));
    for (const c of res.cookies.getAll()) r.cookies.set(c);
    r.headers.set("Cache-Control", "private, no-store");
    return r;
  };
  if (!conSesion && esPrivada(pathname)) return ir(`/entrar?siguiente=${encodeURIComponent(pathname + search)}`);
  if (conSesion && esDeEntrada(pathname)) return ir(INICIO_CON_SESION);
  return res;
}

/** Dónde se consulta la sesión. /recuperar y /auth/confirmar solo pasan por aquí para recibir la CSP con nonce. */
const conSesionEnJuego = (ruta: string) => esPrivada(ruta) || esDeEntrada(ruta);

export const config = {
  // Solo páginas dinámicas: las estáticas (landing, privacidad) se generan al publicar y no pueden llevar nonce,
  // y así la landing y las APIs públicas no gastan una consulta a Supabase.
  // Si agregas una página dinámica nueva, súmala aquí (la prueba "cabeceras de seguridad" lo revisa).
  matcher: [
    "/panel/:path*", "/cuenta/:path*", "/admin/:path*", "/bienvenida", "/nueva-contrasena", "/entrar", "/registro",
    "/recuperar", "/auth/confirmar",
  ],
};
