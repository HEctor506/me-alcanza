-- Fase 2: cuentas de usuario.
--
-- Supabase Auth guarda el correo y la contraseña en auth.users. Aquí van los datos de la app:
--   perfiles         lo que la persona puede ver y editar (su nombre)
--   cuentas          rol y fin de la prueba de Pro: solo el servidor los cambia
--   consentimientos  qué versión de la privacidad aceptó y cuándo
-- Al borrar el usuario en auth.users se borra todo lo suyo (on delete cascade).
-- El navegador nunca habla con la base: el servidor usa la sesión de la persona y estas funciones.

create table public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text check (nombre is null or (nombre = btrim(nombre) and length(nombre) between 1 and 60 and nombre !~ '[[:cntrl:]]')),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
comment on table public.perfiles is 'Datos que la persona edita. Uno por usuario.';

create table public.cuentas (
  id uuid primary key references auth.users (id) on delete cascade,
  rol text not null default 'usuario' check (rol in ('usuario', 'admin')),
  prueba_hasta timestamptz not null,
  creado_en timestamptz not null default now()
);
comment on table public.cuentas is 'Rol y prueba de Pro. Nadie la edita desde la app.';

create table public.consentimientos (
  id bigint generated always as identity primary key,
  usuario_id uuid not null references auth.users (id) on delete cascade,
  documento text not null check (documento in ('privacidad')),
  version text not null check (length(version) between 1 and 40),
  mayor_de_edad boolean not null check (mayor_de_edad),
  aceptado_en timestamptz not null default now(),
  unique (usuario_id, documento, version)
);
comment on table public.consentimientos is 'Constancia de que la persona aceptó una versión de la política y declaró ser mayor de 18.';

alter table public.perfiles enable row level security;
alter table public.cuentas enable row level security;
alter table public.consentimientos enable row level security;

-- Sin acceso directo a las tablas: todo pasa por las funciones de abajo.
revoke all on public.perfiles, public.cuentas, public.consentimientos from anon, authenticated;

-- Limpia un nombre escrito por la persona o que llega de Google. Devuelve null si queda vacío.
create function public.limpiar_nombre(p_nombre text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(left(btrim(regexp_replace(coalesce(p_nombre, ''), '[[:cntrl:]]', '', 'g')), 60)), '')
$$;

-- Plan vigente. La fase 5 sumará aquí las suscripciones pagadas.
create function public.plan_actual(p_usuario uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when c.prueba_hasta > now() then 'pro' else 'gratis' end
  from public.cuentas c
  where c.id = p_usuario
$$;

-- Se ejecuta cuando Supabase crea un usuario (con correo o con Google).
-- La prueba de 14 días empieza aquí. El registro con correo trae el consentimiento en los metadatos;
-- quien entra con Google lo da después, en /bienvenida.
create function public.crear_cuenta_nueva()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.perfiles (id, nombre)
  values (new.id, public.limpiar_nombre(coalesce(v_meta ->> 'nombre', v_meta ->> 'full_name', v_meta ->> 'name')));

  insert into public.cuentas (id, prueba_hasta) values (new.id, now() + interval '14 days');

  if v_meta ->> 'mayor_de_edad' = 'true' and length(v_meta ->> 'version_privacidad') between 1 and 40 then
    insert into public.consentimientos (usuario_id, documento, version, mayor_de_edad)
    values (new.id, 'privacidad', v_meta ->> 'version_privacidad', true);
  end if;
  return new;
end;
$$;

create trigger al_crear_usuario
  after insert on auth.users
  for each row execute function public.crear_cuenta_nueva();

-- Lo que la app necesita saber de quien tiene la sesión abierta.
create function public.mi_cuenta()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'nombre', p.nombre,
    'rol', c.rol,
    'plan', public.plan_actual(c.id),
    'prueba_hasta', c.prueba_hasta,
    'privacidad', (
      select k.version from public.consentimientos k
      where k.usuario_id = c.id and k.documento = 'privacidad'
      order by k.aceptado_en desc, k.id desc
      limit 1
    )
  )
  from public.cuentas c
  join public.perfiles p on p.id = c.id
  where c.id = (select auth.uid())
$$;

create function public.aceptar_privacidad(p_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Se necesita una sesión' using errcode = '42501';
  end if;
  insert into public.consentimientos (usuario_id, documento, version, mayor_de_edad)
  values ((select auth.uid()), 'privacidad', p_version, true)
  on conflict (usuario_id, documento, version) do nothing;
end;
$$;

create function public.actualizar_nombre(p_nombre text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Se necesita una sesión' using errcode = '42501';
  end if;
  update public.perfiles
  set nombre = public.limpiar_nombre(p_nombre), actualizado_en = now()
  where id = (select auth.uid());
end;
$$;

revoke all on function public.limpiar_nombre(text) from public, anon, authenticated;
revoke all on function public.plan_actual(uuid) from public, anon, authenticated;
revoke all on function public.crear_cuenta_nueva() from public, anon, authenticated;
revoke all on function public.mi_cuenta() from public, anon;
revoke all on function public.aceptar_privacidad(text) from public, anon;
revoke all on function public.actualizar_nombre(text) from public, anon;
grant execute on function public.mi_cuenta() to authenticated;
grant execute on function public.aceptar_privacidad(text) to authenticated;
grant execute on function public.actualizar_nombre(text) to authenticated;
