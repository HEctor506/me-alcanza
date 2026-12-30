-- Fase 3: movimientos, gastos fijos, metas y ahorro. Montos en centavos enteros.
-- Las tablas no tienen acceso directo: todo pasa por funciones que usan el id de la sesión (auth.uid()).

create table public.ajustes (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  sueldo integer not null default 0 check (sueldo between 0 and 999999999),
  meta_ahorro integer not null default 0 check (meta_ahorro between 0 and 999999999)
);
create table public.gastos_fijos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  monto integer not null check (monto between 1 and 999999999),
  dia smallint not null check (dia between 1 and 31),
  desde date not null
);
create table public.movimientos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  tipo text not null check (tipo in ('gasto', 'ingreso')),
  monto integer not null check (monto between 1 and 999999999),
  categoria text not null check (length(categoria) between 1 and 40),
  nota text not null default '' check (length(nota) <= 80),
  fecha date not null check (fecha between '2000-01-01' and '2100-12-31'),
  fijo_id uuid references public.gastos_fijos (id) on delete set null,
  creado_en timestamptz not null default now()
);
create table public.metas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  objetivo integer not null check (objetivo between 1 and 999999999),
  creado_en timestamptz not null default now()
);
create table public.aportes_ahorro (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  meta_id uuid references public.metas (id) on delete cascade,
  monto integer not null check (monto <> 0 and abs(monto) <= 999999999),
  fecha date not null
);
create index movimientos_usuario on public.movimientos (usuario_id, fecha desc);
create index fijos_usuario on public.gastos_fijos (usuario_id);
create index metas_usuario on public.metas (usuario_id);
create index aportes_usuario on public.aportes_ahorro (usuario_id);

alter table public.ajustes enable row level security;
alter table public.gastos_fijos enable row level security;
alter table public.movimientos enable row level security;
alter table public.metas enable row level security;
alter table public.aportes_ahorro enable row level security;
revoke all on public.ajustes, public.gastos_fijos, public.movimientos, public.metas, public.aportes_ahorro from anon, authenticated;

create function public.exigir_sesion() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Se necesita una sesión' using errcode = '42501'; end if;
  return (select auth.uid());
end $$;

create function public.mis_datos() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'sueldo', coalesce((select sueldo from public.ajustes where usuario_id = u.id), 0),
    'meta_ahorro', coalesce((select meta_ahorro from public.ajustes where usuario_id = u.id), 0),
    'movimientos', coalesce((select jsonb_agg(to_jsonb(m) - 'usuario_id' - 'creado_en' order by m.fecha desc, m.creado_en desc) from public.movimientos m where m.usuario_id = u.id), '[]'),
    'fijos', coalesce((select jsonb_agg(to_jsonb(f) - 'usuario_id' order by f.dia, f.nombre) from public.gastos_fijos f where f.usuario_id = u.id), '[]'),
    'metas', coalesce((select jsonb_agg(to_jsonb(t) - 'usuario_id' - 'creado_en' order by t.creado_en) from public.metas t where t.usuario_id = u.id), '[]'),
    'aportes', coalesce((select jsonb_agg(to_jsonb(a) - 'usuario_id') from public.aportes_ahorro a where a.usuario_id = u.id), '[]')
  )
  from (select public.exigir_sesion() as id) u
$$;

create function public.guardar_movimiento(p_id uuid, p_tipo text, p_monto integer, p_categoria text, p_nota text, p_fecha date)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  if p_id is null then
    if (select count(*) from public.movimientos where usuario_id = v) >= 20000 then raise exception 'Demasiados movimientos'; end if;
    insert into public.movimientos (usuario_id, tipo, monto, categoria, nota, fecha) values (v, p_tipo, p_monto, p_categoria, p_nota, p_fecha);
  else
    update public.movimientos set tipo = p_tipo, monto = p_monto, categoria = p_categoria, nota = p_nota, fecha = p_fecha
    where id = p_id and usuario_id = v;
  end if;
end $$;

create function public.guardar_fijo(p_nombre text, p_monto integer, p_dia integer, p_desde date)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  if (select count(*) from public.gastos_fijos where usuario_id = v) >= 100 then raise exception 'Demasiados gastos fijos'; end if;
  insert into public.gastos_fijos (usuario_id, nombre, monto, dia, desde) values (v, btrim(p_nombre), p_monto, p_dia, p_desde);
end $$;

create function public.pagar_fijo(p_id uuid, p_fecha date)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  insert into public.movimientos (usuario_id, tipo, monto, categoria, nota, fecha, fijo_id)
  select v, 'gasto', f.monto, 'Gasto fijo', left(f.nombre, 80), p_fecha, f.id
  from public.gastos_fijos f where f.id = p_id and f.usuario_id = v;
end $$;

create function public.guardar_ajustes(p_sueldo integer, p_meta_ahorro integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  insert into public.ajustes values (v, p_sueldo, p_meta_ahorro)
  on conflict (usuario_id) do update set sueldo = excluded.sueldo, meta_ahorro = excluded.meta_ahorro;
end $$;

-- El plan Gratis incluye una meta. El límite se aplica aquí, no solo en la pantalla.
create function public.crear_meta(p_nombre text, p_objetivo integer)
returns text language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  perform pg_advisory_xact_lock(hashtext(v::text));
  if public.plan_actual(v) is distinct from 'pro' and exists (select 1 from public.metas where usuario_id = v) then return 'limite'; end if;
  if (select count(*) from public.metas where usuario_id = v) >= 100 then return 'limite'; end if;
  insert into public.metas (usuario_id, nombre, objetivo) values (v, btrim(p_nombre), p_objetivo);
  return 'ok';
end $$;

create function public.aportar(p_meta uuid, p_monto integer, p_fecha date)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  if not exists (select 1 from public.metas where id = p_meta and usuario_id = v) then raise exception 'Meta no encontrada'; end if;
  if coalesce((select sum(monto) from public.aportes_ahorro where usuario_id = v and meta_id = p_meta), 0) + p_monto < 0 then
    raise exception 'No puedes retirar más de lo guardado';
  end if;
  insert into public.aportes_ahorro (usuario_id, meta_id, monto, fecha) values (v, p_meta, p_monto, p_fecha);
end $$;

create function public.borrar_dato(p_tipo text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  if p_tipo = 'movimiento' then delete from public.movimientos where id = p_id and usuario_id = v;
  elsif p_tipo = 'fijo' then delete from public.gastos_fijos where id = p_id and usuario_id = v;
  elsif p_tipo = 'meta' then delete from public.metas where id = p_id and usuario_id = v;
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'exigir_sesion()', 'mis_datos()', 'guardar_movimiento(uuid,text,integer,text,text,date)', 'guardar_fijo(text,integer,integer,date)',
    'pagar_fijo(uuid,date)', 'guardar_ajustes(integer,integer)', 'crear_meta(text,integer)', 'aportar(uuid,integer,date)', 'borrar_dato(text,uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
