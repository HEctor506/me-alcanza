-- Panel nuevo (igual a Referencia/app-me-alcanza.html): guarda lo que esa versión necesita y la base aún no tenía.
--   * Hora de cada movimiento (la pantalla muestra día y hora exactos).
--   * Moneda, ahorro ideal y "ya pasó la bienvenida" en los ajustes.
--   * Categoría de cada gasto fijo, deudas "fija mensual (sin fin)", nota en metas y en ahorros.
--   * Ahorros para "todas mis metas" (fondo general, sin meta). Al borrar una meta, lo guardado pasa a ese fondo.
--   * Deshacer: borrar devuelve lo borrado y restaurar_dato lo vuelve a poner con el mismo id.
-- Mismas reglas que antes: todo por funciones con auth.uid(), montos en centavos, y las del plan Gratis
-- (deudas, cobros y metas después de la primera en solo lectura; pagar cuotas y borrar lo propio, siempre).

-- ---------- Columnas nuevas ----------

alter table public.ajustes
  add column moneda text not null default 'USD' check (moneda in ('USD', 'CRC', 'MXN', 'COP', 'EUR', 'GTQ', 'PEN', 'ARS', 'CLP', 'DOP')),
  add column ahorro_ideal integer not null default 0 check (ahorro_ideal between 0 and 999999999),
  add column listo boolean not null default false;

alter table public.movimientos add column hora time(0);
update public.movimientos set hora = (creado_en at time zone 'America/Guayaquil')::time(0);
alter table public.movimientos alter column hora set default '12:00', alter column hora set not null;
drop index public.movimientos_usuario;
create index movimientos_usuario on public.movimientos (usuario_id, fecha desc, hora desc);

-- Los pagos que crea la app usan los nombres de categoría de la pantalla nueva.
update public.movimientos set categoria = 'Deudas' where deuda_id is not null and categoria = 'Deuda';
update public.movimientos set categoria = 'Cobro de deuda' where cobro_id is not null and categoria = 'Cobro';

alter table public.gastos_fijos add column categoria text not null default 'Servicios' check (length(categoria) between 1 and 40);

alter table public.deudas add column tipo text not null default 'cuotas' check (tipo in ('cuotas', 'fija'));
alter table public.deudas drop constraint deudas_cuotas_check, drop constraint deudas_check;
alter table public.deudas add constraint deudas_cuotas_segun_tipo check (
  (tipo = 'cuotas' and cuotas between 1 and 600 and pagadas_antes between 0 and cuotas)
  or (tipo = 'fija' and cuotas = 0 and pagadas_antes = 0)
);

alter table public.metas add column nota text not null default '' check (length(nota) <= 80);
alter table public.aportes_ahorro add column nota text not null default '' check (length(nota) <= 100);

-- ---------- Ayudas internas ----------

create function public.hora_ecuador() returns time
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Guayaquil')::time(0)
$$;

-- Lo ahorrado tiene que cuadrar: el total, el fondo general y lo disponible para cada meta nunca bajan de cero.
-- (Lo del fondo general cuenta para todas las metas; lo de una meta, solo para esa.)
create function public.exigir_ahorro_cuadrado(p_usuario uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  total bigint; general bigint;
begin
  select coalesce(sum(monto), 0), coalesce(sum(monto) filter (where meta_id is null), 0)
    into total, general from public.aportes_ahorro where usuario_id = p_usuario;
  if total < 0 or general < 0 or exists (
    select 1 from public.aportes_ahorro where usuario_id = p_usuario and meta_id is not null
    group by meta_id having general + sum(monto) < 0
  ) then
    raise exception 'No puedes retirar más de lo guardado';
  end if;
end $$;

-- ---------- Lectura ----------

create or replace function public.mis_datos() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'sueldo', coalesce(a.sueldo, 0),
    'meta_ahorro', coalesce(a.meta_ahorro, 0),
    'ahorro_ideal', coalesce(a.ahorro_ideal, 0),
    'moneda', coalesce(a.moneda, 'USD'),
    'listo', coalesce(a.listo, false),
    'movimientos', coalesce((select jsonb_agg(to_jsonb(m) - 'usuario_id' - 'creado_en' || jsonb_build_object('hora', to_char(m.hora, 'HH24:MI'))
        order by m.fecha desc, m.hora desc, m.creado_en desc) from public.movimientos m where m.usuario_id = u.id), '[]'),
    'fijos', coalesce((select jsonb_agg(to_jsonb(f) - 'usuario_id' order by f.dia, f.nombre) from public.gastos_fijos f where f.usuario_id = u.id), '[]'),
    'metas', coalesce((select jsonb_agg(to_jsonb(t) - 'usuario_id' - 'creado_en' order by t.creado_en, t.id) from public.metas t where t.usuario_id = u.id), '[]'),
    'aportes', coalesce((select jsonb_agg(to_jsonb(p) - 'usuario_id' - 'creado_en'
        || jsonb_build_object('hora', to_char(p.creado_en at time zone 'America/Guayaquil', 'HH24:MI'))
        order by p.fecha desc, p.creado_en desc) from public.aportes_ahorro p where p.usuario_id = u.id), '[]'),
    'deudas', coalesce((select jsonb_agg(to_jsonb(d) - 'usuario_id' - 'creado_en' order by d.creado_en, d.id) from public.deudas d where d.usuario_id = u.id), '[]'),
    'cobros', coalesce((select jsonb_agg(to_jsonb(c) - 'usuario_id' - 'creado_en' order by c.cobrado_en nulls first, c.fecha) from public.cobros c where c.usuario_id = u.id), '[]')
  )
  from (select public.exigir_sesion() as id) u
  left join public.ajustes a on a.usuario_id = u.id
$$;

-- ---------- Ajustes: cada dato se cambia por separado; null deja el que había ----------

create function public.actualizar_ajustes(p_sueldo integer, p_meta_ahorro integer, p_ahorro_ideal integer, p_moneda text, p_listo boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  insert into public.ajustes (usuario_id) values (v) on conflict (usuario_id) do nothing;
  update public.ajustes set
    sueldo = coalesce(p_sueldo, sueldo),
    meta_ahorro = coalesce(p_meta_ahorro, meta_ahorro),
    ahorro_ideal = coalesce(p_ahorro_ideal, ahorro_ideal),
    moneda = coalesce(p_moneda, moneda),
    listo = coalesce(p_listo, listo)
  where usuario_id = v;
end $$;

-- ---------- Movimientos ----------

create function public.anotar_movimiento(p_tipo text, p_monto integer, p_categoria text, p_nota text, p_fecha date, p_hora time)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion(); r uuid;
begin
  if (select count(*) from public.movimientos where usuario_id = v) >= 20000 then raise exception 'Demasiados movimientos'; end if;
  insert into public.movimientos (usuario_id, tipo, monto, categoria, nota, fecha, hora)
  values (v, p_tipo, p_monto, p_categoria, btrim(coalesce(p_nota, '')), p_fecha, coalesce(p_hora, public.hora_ecuador()))
  returning id into r;
  return r;
end $$;

-- ---------- Gastos fijos, deudas y cobros: crear ----------

create function public.crear_fijo(p_nombre text, p_monto integer, p_dia integer, p_categoria text, p_desde date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion(); r uuid;
begin
  if (select count(*) from public.gastos_fijos where usuario_id = v) >= 100 then raise exception 'Demasiados gastos fijos'; end if;
  insert into public.gastos_fijos (usuario_id, nombre, monto, dia, categoria, desde)
  values (v, btrim(p_nombre), p_monto, p_dia, p_categoria, p_desde) returning id into r;
  return r;
end $$;

create function public.crear_deuda(p_nombre text, p_tipo text, p_cuota integer, p_cuotas integer, p_pagadas_antes integer, p_dia integer, p_desde date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion(); r uuid;
begin
  perform public.exigir_pro(v);
  if (select count(*) from public.deudas where usuario_id = v) >= 100 then raise exception 'Demasiadas deudas'; end if;
  insert into public.deudas (usuario_id, nombre, tipo, cuota, cuotas, pagadas_antes, dia, desde)
  values (v, btrim(p_nombre), p_tipo,  p_cuota,
          case when p_tipo = 'fija' then 0 else p_cuotas end,
          case when p_tipo = 'fija' then 0 else least(greatest(coalesce(p_pagadas_antes, 0), 0), p_cuotas) end,
          p_dia, p_desde)
  returning id into r;
  return r;
end $$;

create function public.crear_cobro(p_persona text, p_monto integer, p_nota text, p_fecha date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion(); r uuid;
begin
  perform public.exigir_pro(v);
  if (select count(*) from public.cobros where usuario_id = v) >= 1000 then raise exception 'Demasiados cobros'; end if;
  insert into public.cobros (usuario_id, persona, monto, nota, fecha) values (v, btrim(p_persona), p_monto, btrim(coalesce(p_nota, '')), p_fecha)
  returning id into r;
  return r;
end $$;

-- Pagar un gasto fijo o una cuota: anota el gasto y devuelve su id (para "Deshacer").
-- Pagar cuotas se permite también en Gratis. Una deuda en cuotas no pasa del total.
create function public.pagar_compromiso(p_tipo text, p_id uuid, p_fecha date, p_hora time)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid := public.exigir_sesion();
  f public.gastos_fijos%rowtype;
  d public.deudas%rowtype;
  r uuid;
begin
  perform pg_advisory_xact_lock(hashtext(v::text));
  if (select count(*) from public.movimientos where usuario_id = v) >= 20000 then raise exception 'Demasiados movimientos'; end if;
  if p_tipo = 'fijo' then
    select * into f from public.gastos_fijos where id = p_id and usuario_id = v;
    if not found then raise exception 'Gasto fijo no encontrado'; end if;
    insert into public.movimientos (usuario_id, tipo, monto, categoria, nota, fecha, hora, fijo_id)
    values (v, 'gasto', f.monto, f.categoria, left(f.nombre, 80), p_fecha, coalesce(p_hora, public.hora_ecuador()), f.id) returning id into r;
  elsif p_tipo = 'deuda' then
    select * into d from public.deudas where id = p_id and usuario_id = v;
    if not found then raise exception 'Deuda no encontrada'; end if;
    if d.tipo = 'cuotas' and d.pagadas_antes + (select count(*) from public.movimientos where deuda_id = d.id) >= d.cuotas then
      raise exception 'Esa deuda ya está pagada';
    end if;
    insert into public.movimientos (usuario_id, tipo, monto, categoria, nota, fecha, hora, deuda_id)
    values (v, 'gasto', d.cuota, 'Deudas', left(d.nombre, 80), p_fecha, coalesce(p_hora, public.hora_ecuador()), d.id) returning id into r;
  else
    raise exception 'Tipo desconocido';
  end if;
  return r;
end $$;

-- Al cobrar se anota el ingreso ("Cobro de deuda"); al deshacerlo se borra ese ingreso.
create or replace function public.marcar_cobrado(p_id uuid, p_cobrado boolean, p_fecha date)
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
    insert into public.movimientos (usuario_id, tipo, monto, categoria, nota, fecha, hora, cobro_id)
    values (v, 'ingreso', c.monto, 'Cobro de deuda', left(c.persona, 80), p_fecha, public.hora_ecuador(), c.id);
  elsif not p_cobrado and c.cobrado_en is not null then
    update public.cobros set cobrado_en = null where id = c.id;
    delete from public.movimientos where cobro_id = c.id and usuario_id = v;
  end if;
end $$;

-- ---------- Metas y ahorro ----------

-- Crea (p_id null) o edita una meta. En Gratis: una sola meta y solo la más antigua se edita.
create function public.guardar_meta(p_id uuid, p_nombre text, p_objetivo integer, p_nota text)
returns text language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  perform pg_advisory_xact_lock(hashtext(v::text));
  if p_id is null then
    if public.plan_actual(v) is distinct from 'pro' and exists (select 1 from public.metas where usuario_id = v) then return 'limite'; end if;
    if (select count(*) from public.metas where usuario_id = v) >= 100 then return 'limite'; end if;
    insert into public.metas (usuario_id, nombre, objetivo, nota) values (v, btrim(p_nombre), p_objetivo, btrim(coalesce(p_nota, '')));
  else
    if not public.meta_editable(v, p_id) then perform public.exigir_pro(v); end if;
    update public.metas set nombre = btrim(p_nombre), objetivo = p_objetivo, nota = btrim(coalesce(p_nota, '')) where id = p_id and usuario_id = v;
  end if;
  return 'ok';
end $$;

-- Ahorrar (monto positivo) o retirar (negativo), para una meta o para todas (p_meta null).
create function public.guardar_ahorro(p_meta uuid, p_monto integer, p_nota text, p_fecha date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion(); r uuid;
begin
  perform pg_advisory_xact_lock(hashtext(v::text));
  if p_meta is not null then
    if not exists (select 1 from public.metas where id = p_meta and usuario_id = v) then raise exception 'Meta no encontrada'; end if;
    if not public.meta_editable(v, p_meta) then perform public.exigir_pro(v); end if;
  end if;
  if (select count(*) from public.aportes_ahorro where usuario_id = v) >= 20000 then raise exception 'Demasiados aportes'; end if;
  insert into public.aportes_ahorro (usuario_id, meta_id, monto, nota, fecha) values (v, p_meta, p_monto, btrim(coalesce(p_nota, '')), p_fecha)
  returning id into r;
  perform public.exigir_ahorro_cuadrado(v);
  return r;
end $$;

-- ---------- Borrar (con Deshacer) ----------

-- Borra algo propio y devuelve lo borrado. Para gastos fijos, deudas y cobros incluye en "pagos"
-- los movimientos que estaban enlazados, para volver a enlazarlos si se deshace.
create function public.eliminar_dato(p_tipo text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v uuid := public.exigir_sesion();
  r jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(v::text));
  if p_tipo = 'movimiento' then
    delete from public.movimientos where id = p_id and usuario_id = v returning to_jsonb(movimientos.*) into r;
  elsif p_tipo = 'fijo' then
    r := jsonb_build_object('pagos', coalesce((select jsonb_agg(id) from public.movimientos where fijo_id = p_id and usuario_id = v), '[]'));
    delete from public.gastos_fijos where id = p_id and usuario_id = v returning r || to_jsonb(gastos_fijos.*) into r;
  elsif p_tipo = 'deuda' then
    r := jsonb_build_object('pagos', coalesce((select jsonb_agg(id) from public.movimientos where deuda_id = p_id and usuario_id = v), '[]'));
    delete from public.deudas where id = p_id and usuario_id = v returning r || to_jsonb(deudas.*) into r;
  elsif p_tipo = 'cobro' then
    r := jsonb_build_object('pagos', coalesce((select jsonb_agg(id) from public.movimientos where cobro_id = p_id and usuario_id = v), '[]'));
    delete from public.cobros where id = p_id and usuario_id = v returning r || to_jsonb(cobros.*) into r;
  elsif p_tipo = 'meta' then
    -- Lo guardado para esa meta pasa a contar para todas las metas.
    update public.aportes_ahorro set meta_id = null where meta_id = p_id and usuario_id = v;
    delete from public.metas where id = p_id and usuario_id = v returning to_jsonb(metas.*) into r;
  elsif p_tipo = 'aporte' then
    delete from public.aportes_ahorro where id = p_id and usuario_id = v returning to_jsonb(aportes_ahorro.*) into r;
    perform public.exigir_ahorro_cuadrado(v);
  else
    raise exception 'Tipo desconocido';
  end if;
  return r - 'usuario_id';
end $$;

-- Vuelve a poner lo que eliminar_dato devolvió. Todo se revisa de nuevo: el dueño es siempre quien tiene
-- la sesión, los enlaces solo se aceptan si son suyos y las reglas del plan valen igual que al crear.
create function public.restaurar_dato(p_tipo text, p_dato jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v uuid := public.exigir_sesion();
  m public.movimientos%rowtype;
  f public.gastos_fijos%rowtype;
  d public.deudas%rowtype;
  c public.cobros%rowtype;
  a public.aportes_ahorro%rowtype;
  pagos uuid[] := array(select jsonb_array_elements_text(coalesce(p_dato -> 'pagos', '[]'))::uuid);
begin
  perform pg_advisory_xact_lock(hashtext(v::text));
  if p_tipo = 'movimiento' then
    m := jsonb_populate_record(null::public.movimientos, p_dato);
    if (select count(*) from public.movimientos where usuario_id = v) >= 20000 then raise exception 'Demasiados movimientos'; end if;
    insert into public.movimientos (id, usuario_id, tipo, monto, categoria, nota, fecha, hora, fijo_id, deuda_id, cobro_id)
    values (coalesce(m.id, gen_random_uuid()), v, m.tipo, m.monto, m.categoria, coalesce(m.nota, ''), m.fecha, coalesce(m.hora, '12:00'),
      (select id from public.gastos_fijos where id = m.fijo_id and usuario_id = v),
      (select id from public.deudas where id = m.deuda_id and usuario_id = v),
      (select id from public.cobros where id = m.cobro_id and usuario_id = v))
    on conflict (id) do nothing;
  elsif p_tipo = 'fijo' then
    f := jsonb_populate_record(null::public.gastos_fijos, p_dato);
    if (select count(*) from public.gastos_fijos where usuario_id = v) >= 100 then raise exception 'Demasiados gastos fijos'; end if;
    insert into public.gastos_fijos (id, usuario_id, nombre, monto, dia, categoria, desde)
    values (coalesce(f.id, gen_random_uuid()), v, f.nombre, f.monto, f.dia, coalesce(f.categoria, 'Servicios'), f.desde)
    on conflict (id) do nothing;
    update public.movimientos set fijo_id = f.id where id = any(pagos) and usuario_id = v and fijo_id is null
      and exists (select 1 from public.gastos_fijos where id = f.id and usuario_id = v);
  elsif p_tipo = 'deuda' then
    perform public.exigir_pro(v);
    d := jsonb_populate_record(null::public.deudas, p_dato);
    if (select count(*) from public.deudas where usuario_id = v) >= 100 then raise exception 'Demasiadas deudas'; end if;
    insert into public.deudas (id, usuario_id, nombre, tipo, cuota, cuotas, pagadas_antes, dia, desde)
    values (coalesce(d.id, gen_random_uuid()), v, d.nombre, coalesce(d.tipo, 'cuotas'), d.cuota, d.cuotas, coalesce(d.pagadas_antes, 0), d.dia, d.desde)
    on conflict (id) do nothing;
    update public.movimientos set deuda_id = d.id where id = any(pagos) and usuario_id = v and deuda_id is null
      and exists (select 1 from public.deudas where id = d.id and usuario_id = v);
  elsif p_tipo = 'cobro' then
    perform public.exigir_pro(v);
    c := jsonb_populate_record(null::public.cobros, p_dato);
    if (select count(*) from public.cobros where usuario_id = v) >= 1000 then raise exception 'Demasiados cobros'; end if;
    insert into public.cobros (id, usuario_id, persona, monto, nota, fecha, cobrado_en)
    values (coalesce(c.id, gen_random_uuid()), v, c.persona, c.monto, coalesce(c.nota, ''), c.fecha, c.cobrado_en)
    on conflict (id) do nothing;
    update public.movimientos set cobro_id = c.id where id = any(pagos) and usuario_id = v and cobro_id is null
      and exists (select 1 from public.cobros where id = c.id and usuario_id = v);
  elsif p_tipo = 'aporte' then
    a := jsonb_populate_record(null::public.aportes_ahorro, p_dato);
    if a.meta_id is not null then
      if not exists (select 1 from public.metas where id = a.meta_id and usuario_id = v) then a.meta_id := null;
      elsif not public.meta_editable(v, a.meta_id) then perform public.exigir_pro(v); end if;
    end if;
    if (select count(*) from public.aportes_ahorro where usuario_id = v) >= 20000 then raise exception 'Demasiados aportes'; end if;
    insert into public.aportes_ahorro (id, usuario_id, meta_id, monto, nota, fecha, creado_en)
    values (coalesce(a.id, gen_random_uuid()), v, a.meta_id, a.monto, coalesce(a.nota, ''), a.fecha, coalesce(a.creado_en, now()))
    on conflict (id) do nothing;
    perform public.exigir_ahorro_cuadrado(v);
  else
    raise exception 'Tipo desconocido';
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['hora_ecuador()', 'exigir_ahorro_cuadrado(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'mis_datos()', 'actualizar_ajustes(integer,integer,integer,text,boolean)',
    'anotar_movimiento(text,integer,text,text,date,time)', 'crear_fijo(text,integer,integer,text,date)',
    'crear_deuda(text,text,integer,integer,integer,integer,date)', 'crear_cobro(text,integer,text,date)',
    'pagar_compromiso(text,uuid,date,time)', 'marcar_cobrado(uuid,boolean,date)', 'guardar_meta(uuid,text,integer,text)',
    'guardar_ahorro(uuid,integer,text,date)', 'eliminar_dato(text,uuid)', 'restaurar_dato(text,jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
