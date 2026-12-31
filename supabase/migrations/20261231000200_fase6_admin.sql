-- Fase 6: panel de administración. El administrador ve usuarios, planes y métricas, nunca los movimientos,
-- montos, metas, deudas ni cobros de nadie. Cada cambio que hace queda en auditoria_admin.
-- El rol 'admin' solo se asigna desde el SQL Editor de Supabase.

create table public.auditoria_admin (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users (id) on delete set null,
  accion text not null check (accion in ('extender_prueba', 'terminar_prueba')),
  usuario_id uuid,
  detalle jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now()
);
create index auditoria_admin_fecha on public.auditoria_admin (creado_en desc);
alter table public.auditoria_admin enable row level security;
revoke all on public.auditoria_admin from anon, authenticated;
comment on table public.auditoria_admin is 'Quién cambió qué desde el panel de administración.';

create function public.exigir_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  if not exists (select 1 from public.cuentas where id = v and rol = 'admin') then
    raise exception 'Solo administradores' using errcode = '42501';
  end if;
  return v;
end $$;

-- Números generales. Solo conteos: nada de montos.
-- plpgsql con perform: así la comprobación de administrador se ejecuta siempre (en una consulta SQL
-- Postgres puede descartar una subconsulta cuyo resultado no se usa).
create function public.admin_resumen() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  return jsonb_build_object(
    'usuarios', (select count(*) from public.cuentas),
    'en_prueba', (select count(*) from public.cuentas where rol <> 'admin' and prueba_hasta > now()),
    'gratis', (select count(*) from public.cuentas where rol <> 'admin' and prueba_hasta <= now()),
    'admins', (select count(*) from public.cuentas where rol = 'admin'),
    'nuevos_7_dias', (select count(*) from public.cuentas where creado_en > now() - interval '7 days'),
    'nuevos_30_dias', (select count(*) from public.cuentas where creado_en > now() - interval '30 days'),
    'activos_7_dias', (select count(distinct usuario_id) from public.movimientos where creado_en > now() - interval '7 days'),
    'lista_espera', (select count(*) from public.lista_espera),
    'registros_por_dia', coalesce((
      select jsonb_agg(jsonb_build_object('dia', dia, 'n', n) order by dia)
      from (select (creado_en at time zone 'America/Guayaquil')::date dia, count(*) n from public.cuentas
            where creado_en > now() - interval '30 days' group by 1) r), '[]'),
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', nombre, 'origen', origen, 'n', n) order by n desc)
      from (select nombre, coalesce(origen, 'directo') origen, count(*) n from public.eventos
            where creado_en > now() - interval '30 days' group by 1, 2) e), '[]')
  );
end $$;

-- Lista de usuarios, 50 por página, buscando por correo o nombre.
create function public.admin_usuarios(p_busqueda text, p_pagina integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  r jsonb;
  b text := replace(replace(coalesce(p_busqueda, ''), '%', ''), '_', '');
begin
  perform public.exigir_admin();
  with filtro as (
    select u.id, u.email, p.nombre, c.rol, c.prueba_hasta, c.creado_en, public.plan_actual(c.id) plan,
           (select k.version from public.consentimientos k where k.usuario_id = c.id order by k.aceptado_en desc, k.id desc limit 1) privacidad
    from public.cuentas c
    join auth.users u on u.id = c.id
    join public.perfiles p on p.id = c.id
    where b = '' or u.email ilike '%' || b || '%' or p.nombre ilike '%' || b || '%'
  )
  select jsonb_build_object(
    'total', (select count(*) from filtro),
    'usuarios', coalesce((
      select jsonb_agg(to_jsonb(f) order by f.creado_en desc)
      from (select * from filtro order by creado_en desc limit 50 offset greatest(coalesce(p_pagina, 0), 0) * 50) f), '[]')
  ) into r;
  return r;
end $$;

-- Suma días de Pro de prueba (por ejemplo, para compensar un problema). Negativo no: para eso está terminar.
create function public.admin_extender_prueba(p_usuario uuid, p_dias integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v uuid := public.exigir_admin();
  antes timestamptz;
begin
  if p_dias not between 1 and 365 then raise exception 'Días fuera de rango'; end if;
  select prueba_hasta into antes from public.cuentas where id = p_usuario for update;
  if not found then raise exception 'Usuario no encontrado'; end if;
  update public.cuentas set prueba_hasta = greatest(antes, now()) + make_interval(days => p_dias) where id = p_usuario;
  insert into public.auditoria_admin (admin_id, accion, usuario_id, detalle)
  values (v, 'extender_prueba', p_usuario, jsonb_build_object('dias', p_dias, 'antes', antes));
end $$;

create function public.admin_terminar_prueba(p_usuario uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v uuid := public.exigir_admin();
  antes timestamptz;
begin
  select prueba_hasta into antes from public.cuentas where id = p_usuario for update;
  if not found then raise exception 'Usuario no encontrado'; end if;
  update public.cuentas set prueba_hasta = least(antes, now()) where id = p_usuario;
  insert into public.auditoria_admin (admin_id, accion, usuario_id, detalle)
  values (v, 'terminar_prueba', p_usuario, jsonb_build_object('antes', antes));
end $$;

create function public.admin_auditoria() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'accion', x.accion, 'detalle', x.detalle, 'creado_en', x.creado_en,
    'admin', (select email from auth.users where id = x.admin_id),
    'usuario', (select email from auth.users where id = x.usuario_id)
  ) order by x.creado_en desc), '[]')
  from (select * from public.auditoria_admin order by creado_en desc limit 50) x);
end $$;

revoke all on function public.exigir_admin() from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['admin_resumen()', 'admin_usuarios(text,integer)', 'admin_extender_prueba(uuid,integer)', 'admin_terminar_prueba(uuid)', 'admin_auditoria()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
