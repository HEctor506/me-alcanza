-- Cambiar el correo de la cuenta y límites por persona para las acciones delicadas de "Mi cuenta".
--
-- El cambio de correo lo hace Supabase Auth (updateUser + enlace de confirmación). Aquí solo va el límite:
--   correo      5 pedidos por hora: cada pedido envía uno o dos correos (al nuevo y, con "Secure email change",
--               también al actual) y el correo de fábrica de Supabase envía muy pocos por hora.
--   contrasena  10 intentos cada 15 minutos: el formulario pide la contraseña actual, así nadie la adivina a ciegas
--               con la sesión abierta en un celular ajeno.
-- Cada persona gasta solo su propia cuota (la clave es su id), como el límite del panel.

create function public.consumir_limite_cuenta(p_accion text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  if p_accion = 'correo' then return public.consumir_limite('correo:' || v::text, 5, 3600); end if;
  if p_accion = 'contrasena' then return public.consumir_limite('contrasena:' || v::text, 10, 900); end if;
  raise exception 'Acción desconocida' using errcode = '22023';
end $$;

revoke all on function public.consumir_limite_cuenta(text) from public, anon;
grant execute on function public.consumir_limite_cuenta(text) to authenticated;
