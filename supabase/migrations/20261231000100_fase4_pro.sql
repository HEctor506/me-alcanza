-- Fase 4: deudas en cuotas, cobros (quién te debe), editar gastos fijos y metas, historial de ahorro,
-- límites del plan en la base y límite de peticiones por persona.
--
-- Reglas del plan (las aplica la base, no solo la pantalla):
--   Pro (prueba, pago o administrador): todo.
--   Gratis: la meta más antigua funciona normal; las demás metas, las deudas y los cobros quedan en solo lectura.
--   Siempre se puede borrar lo propio, y se puede marcar pagada una cuota: las deudas siguen contando en el cálculo
--   y sin eso la app diría para siempre que la cuota está atrasada.

create table public.deudas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  cuota integer not null check (cuota between 1 and 999999999),
  cuotas smallint not null check (cuotas between 1 and 600),
  pagadas_antes smallint not null default 0 check (pagadas_antes >= 0 and pagadas_antes <= cuotas),
  dia smallint not null check (dia between 1 and 31),
  desde date not null,
  creado_en timestamptz not null default now()
);
create table public.cobros (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  persona text not null check (length(btrim(persona)) between 1 and 60),
  monto integer not null check (monto between 1 and 999999999),
  nota text not null default '' check (length(nota) <= 80),
  fecha date not null check (fecha between '2000-01-01' and '2100-12-31'),
  cobrado_en date,
  creado_en timestamptz not null default now()
);
create index deudas_usuario on public.deudas (usuario_id);
create index cobros_usuario on public.cobros (usuario_id);

alter table public.movimientos
  add column deuda_id uuid references public.deudas (id) on delete set null,
  add column cobro_id uuid references public.cobros (id) on delete set null;
alter table public.aportes_ahorro add column creado_en timestamptz not null default now();

alter table public.deudas enable row level security;
alter table public.cobros enable row level security;
revoke all on public.deudas, public.cobros from anon, authenticated;

comment on table public.cobros is 'Dinero que otras personas le deben al usuario. "persona" es el nombre que el usuario escribe.';

-- ---------- Ayudas internas ----------

create function public.exigir_pro(p_usuario uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.plan_actual(p_usuario) is distinct from 'pro' then
    raise exception 'solo_pro' using errcode = 'P0001', hint = 'Esta función es del plan Pro.';
  end if;
end $$;

-- La meta que sigue funcionando en Gratis: la más antigua.
create function public.meta_editable(p_usuario uuid, p_meta uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.plan_actual(p_usuario) = 'pro'
      or p_meta = (select id from public.metas where usuario_id = p_usuario order by creado_en, id limit 1)
$$;

-- Límite de peticiones para quien tiene la sesión: 90 cambios por minuto. Solo gasta su propia cuota.
create function public.consumir_mi_limite() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  return public.consumir_limite('panel:' || public.exigir_sesion()::text, 90, 60);
end $$;

-- ---------- Lectura ----------

create or replace function public.mis_datos() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'sueldo', coalesce((select sueldo from public.ajustes where usuario_id = u.id), 0),
    'meta_ahorro', coalesce((select meta_ahorro from public.ajustes where usuario_id = u.id), 0),
    'movimientos', coalesce((select jsonb_agg(to_jsonb(m) - 'usuario_id' - 'creado_en' order by m.fecha desc, m.creado_en desc) from public.movimientos m where m.usuario_id = u.id), '[]'),
    'fijos', coalesce((select jsonb_agg(to_jsonb(f) - 'usuario_id' order by f.dia, f.nombre) from public.gastos_fijos f where f.usuario_id = u.id), '[]'),
    'metas', coalesce((select jsonb_agg(to_jsonb(t) - 'usuario_id' - 'creado_en' order by t.creado_en, t.id) from public.metas t where t.usuario_id = u.id), '[]'),
    'aportes', coalesce((select jsonb_agg(to_jsonb(a) - 'usuario_id' - 'creado_en' order by a.fecha desc, a.creado_en desc) from public.aportes_ahorro a where a.usuario_id = u.id), '[]'),
    'deudas', coalesce((select jsonb_agg(to_jsonb(d) - 'usuario_id' - 'creado_en' order by d.dia, d.nombre) from public.deudas d where d.usuario_id = u.id), '[]'),
    'cobros', coalesce((select jsonb_agg(to_jsonb(c) - 'usuario_id' - 'creado_en' order by c.cobrado_en nulls first, c.fecha desc) from public.cobros c where c.usuario_id = u.id), '[]')
  )
  from (select public.exigir_sesion() as id) u
$$;

-- ---------- Gastos fijos y metas: editar ----------

create function public.editar_fijo(p_id uuid, p_nombre text, p_monto integer, p_dia integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  update public.gastos_fijos set nombre = btrim(p_nombre), monto = p_monto, dia = p_dia where id = p_id and usuario_id = v;
end $$;

create function public.editar_meta(p_id uuid, p_nombre text, p_objetivo integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  if not public.meta_editable(v, p_id) then perform public.exigir_pro(v); end if;
  update public.metas set nombre = btrim(p_nombre), objetivo = p_objetivo where id = p_id and usuario_id = v;
end $$;

-- Guardar o retirar: en Gratis solo en la meta más antigua.
create or replace function public.aportar(p_meta uuid, p_monto integer, p_fecha date)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  perform pg_advisory_xact_lock(hashtext(v::text));
  if not exists (select 1 from public.metas where id = p_meta and usuario_id = v) then raise exception 'Meta no encontrada'; end if;
  if not public.meta_editable(v, p_meta) then perform public.exigir_pro(v); end if;
  if coalesce((select sum(monto) from public.aportes_ahorro where usuario_id = v and meta_id = p_meta), 0) + p_monto < 0 then
    raise exception 'No puedes retirar más de lo guardado';
  end if;
  if (select count(*) from public.aportes_ahorro where usuario_id = v) >= 20000 then raise exception 'Demasiados aportes'; end if;
  insert into public.aportes_ahorro (usuario_id, meta_id, monto, fecha) values (v, p_meta, p_monto, p_fecha);
end $$;

-- ---------- Deudas ----------

create function public.guardar_deuda(p_id uuid, p_nombre text, p_cuota integer, p_cuotas integer, p_pagadas_antes integer, p_dia integer, p_desde date)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  perform public.exigir_pro(v);
  if p_id is null then
    if (select count(*) from public.deudas where usuario_id = v) >= 100 then raise exception 'Demasiadas deudas'; end if;
    insert into public.deudas (usuario_id, nombre, cuota, cuotas, pagadas_antes, dia, desde)
    values (v, btrim(p_nombre), p_cuota, p_cuotas, p_pagadas_antes, p_dia, p_desde);
  else
    update public.deudas set nombre = btrim(p_nombre), cuota = p_cuota, cuotas = p_cuotas, pagadas_antes = p_pagadas_antes, dia = p_dia, desde = p_desde
    where id = p_id and usuario_id = v;
  end if;
end $$;

-- Anota el pago de una cuota como gasto. Permitido también en Gratis (ver arriba). No pasa del total de cuotas.
create function public.pagar_deuda(p_id uuid, p_fecha date)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v uuid := public.exigir_sesion();
  d public.deudas%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext(v::text));
  select * into d from public.deudas where id = p_id and usuario_id = v;
  if not found then raise exception 'Deuda no encontrada'; end if;
  if d.pagadas_antes + (select count(*) from public.movimientos where deuda_id = d.id) >= d.cuotas then return 'pagada'; end if;
  insert into public.movimientos (usuario_id, tipo, monto, categoria, nota, fecha, deuda_id)
  values (v, 'gasto', d.cuota, 'Deuda', left(d.nombre, 80), p_fecha, d.id);
  return 'ok';
end $$;

-- ---------- Cobros ----------

create function public.guardar_cobro(p_id uuid, p_persona text, p_monto integer, p_nota text, p_fecha date)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  perform public.exigir_pro(v);
  if p_id is null then
    if (select count(*) from public.cobros where usuario_id = v) >= 1000 then raise exception 'Demasiados cobros'; end if;
    insert into public.cobros (usuario_id, persona, monto, nota, fecha) values (v, btrim(p_persona), p_monto, btrim(coalesce(p_nota, '')), p_fecha);
  else
    update public.cobros set persona = btrim(p_persona), monto = p_monto, nota = btrim(coalesce(p_nota, '')), fecha = p_fecha
    where id = p_id and usuario_id = v;
  end if;
end $$;

-- Al cobrar se anota el ingreso; al deshacerlo se borra ese ingreso.
create function public.marcar_cobrado(p_id uuid, p_cobrado boolean, p_fecha date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v uuid := public.exigir_sesion();
  c public.cobros%rowtype;
begin
  perform public.exigir_pro(v);
  perform pg_advisory_xact_lock(hashtext(v::text));
  select * into c from public.cobros where id = p_id and usuario_id = v;
  if not found then raise exception 'Cobro no encontrado'; end if;
  if p_cobrado and c.cobrado_en is null then
    update public.cobros set cobrado_en = p_fecha where id = c.id;
    insert into public.movimientos (usuario_id, tipo, monto, categoria, nota, fecha, cobro_id)
    values (v, 'ingreso', c.monto, 'Cobro', left(c.persona, 80), p_fecha, c.id);
  elsif not p_cobrado and c.cobrado_en is not null then
    update public.cobros set cobrado_en = null where id = c.id;
    delete from public.movimientos where cobro_id = c.id and usuario_id = v;
  end if;
end $$;

-- ---------- Borrar: siempre permitido sobre lo propio ----------

create or replace function public.borrar_dato(p_tipo text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v uuid := public.exigir_sesion();
  a public.aportes_ahorro%rowtype;
begin
  if p_tipo = 'movimiento' then delete from public.movimientos where id = p_id and usuario_id = v;
  elsif p_tipo = 'fijo' then delete from public.gastos_fijos where id = p_id and usuario_id = v;
  elsif p_tipo = 'meta' then delete from public.metas where id = p_id and usuario_id = v;
  elsif p_tipo = 'deuda' then delete from public.deudas where id = p_id and usuario_id = v;
  elsif p_tipo = 'cobro' then delete from public.cobros where id = p_id and usuario_id = v;
  elsif p_tipo = 'aporte' then
    perform pg_advisory_xact_lock(hashtext(v::text));
    select * into a from public.aportes_ahorro where id = p_id and usuario_id = v;
    if not found then return; end if;
    -- Borrar un depósito no puede dejar la meta en negativo (si después se retiró).
    if coalesce((select sum(monto) from public.aportes_ahorro where usuario_id = v and meta_id is not distinct from a.meta_id), 0) - a.monto < 0 then
      raise exception 'No puedes retirar más de lo guardado';
    end if;
    delete from public.aportes_ahorro where id = a.id;
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['exigir_pro(uuid)', 'meta_editable(uuid,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'consumir_mi_limite()', 'mis_datos()', 'editar_fijo(uuid,text,integer,integer)', 'editar_meta(uuid,text,integer)',
    'aportar(uuid,integer,date)', 'guardar_deuda(uuid,text,integer,integer,integer,integer,date)', 'pagar_deuda(uuid,date)',
    'guardar_cobro(uuid,text,integer,text,date)', 'marcar_cobrado(uuid,boolean,date)', 'borrar_dato(text,uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
