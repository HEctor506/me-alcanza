-- El rol 'admin' (desarrollo y administración) tiene siempre todas las funciones Pro, sin pagar.
-- El rol solo se cambia desde el SQL Editor de Supabase: la app no tiene forma de asignarlo.
create or replace function public.plan_actual(p_usuario uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when c.rol = 'admin' or c.prueba_hasta > now() then 'pro' else 'gratis' end
  from public.cuentas c
  where c.id = p_usuario
$$;
