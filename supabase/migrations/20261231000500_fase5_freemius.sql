-- Fase 5: pagos con Freemius.
--
-- Cómo llega el estado del pago:
--   1. Freemius avisa por webhook (/api/freemius/webhook). El servidor revisa la firma, anota el evento una sola vez
--      (webhook_eventos) y NO confía en lo que dice el aviso: vuelve a pedirle a la API de Freemius el estado real de la
--      licencia y lo guarda aquí con fs_guardar_suscripcion.
--   2. Al volver del pago (/pro/listo) se hace lo mismo, para que la persona vea Pro sin esperar el aviso.
-- Una licencia de Freemius = una fila de suscripciones. Si la persona cancela la renovación, sigue en Pro hasta que vence.
-- Solo el servidor (clave secreta) escribe; la persona solo lee lo suyo con mi_suscripcion().

create table public.suscripciones (
  licencia_id bigint primary key check (licencia_id > 0),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  fs_usuario_id bigint not null check (fs_usuario_id > 0),
  plan_id bigint not null,
  -- El servidor decide si el plan de Freemius es el Pro de la app (FREEMIUS_PLAN_ID).
  es_pro boolean not null,
  ciclo text not null check (ciclo in ('mensual', 'anual', 'unico')),
  -- null: no vence (pago único de por vida).
  vence_en timestamptz,
  -- Cancelada desde el panel de Freemius (por ejemplo, tras un reembolso): deja de dar Pro al momento.
  licencia_cancelada boolean not null default false,
  -- La persona canceló la renovación: sigue en Pro hasta vence_en y no se le vuelve a cobrar.
  renovacion_cancelada boolean not null default false,
  proximo_pago timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index suscripciones_usuario on public.suscripciones (usuario_id);
create index suscripciones_fs_usuario on public.suscripciones (fs_usuario_id);
comment on table public.suscripciones is 'Licencias de Freemius. Se escriben solo con datos pedidos a la API de Freemius, nunca con lo que trae el aviso.';

create table public.webhook_eventos (
  id text primary key check (length(id) between 1 and 100),
  tipo text not null check (length(tipo) between 1 and 80),
  licencia_id bigint,
  estado text not null check (estado in ('recibido', 'procesado', 'ignorado', 'sin_usuario', 'error')),
  intentos integer not null default 1,
  recibido_en timestamptz not null default now(),
  procesado_en timestamptz
);
create index webhook_eventos_fecha on public.webhook_eventos (recibido_en desc);
comment on table public.webhook_eventos is 'Avisos de Freemius ya recibidos: el mismo aviso repetido no se procesa dos veces.';

alter table public.suscripciones enable row level security;
alter table public.webhook_eventos enable row level security;
revoke all on public.suscripciones, public.webhook_eventos from anon, authenticated;

-- Días de gracia después del vencimiento mientras Freemius reintenta cobrar una renovación que falló.
-- No aplica si la persona canceló la renovación.
create function public.suscripcion_vigente(s public.suscripciones) returns boolean
language sql stable set search_path = '' as $$
  select s.es_pro and not s.licencia_cancelada and (
    s.vence_en is null
    or s.vence_en > now()
    or (not s.renovacion_cancelada and s.vence_en + interval '3 days' > now())
  )
$$;

-- Plan vigente: administrador, prueba de 14 días o una suscripción de Freemius vigente.
create or replace function public.plan_actual(p_usuario uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when c.rol = 'admin' or c.prueba_hasta > now() then 'pro'
    when exists (select 1 from public.suscripciones s where s.usuario_id = c.id and public.suscripcion_vigente(s)) then 'pro'
    else 'gratis'
  end
  from public.cuentas c
  where c.id = p_usuario
$$;

-- ---------- Solo el servidor ----------

-- Anota un aviso. Devuelve true si hay que procesarlo: es nuevo, o la vez anterior falló o no encontró a la persona.
create function public.fs_registrar_evento(p_id text, p_tipo text, p_licencia bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_estado text;
begin
  insert into public.webhook_eventos (id, tipo, licencia_id, estado) values (p_id, p_tipo, p_licencia, 'recibido')
  on conflict (id) do nothing;
  if found then return true; end if;
  select estado into v_estado from public.webhook_eventos where id = p_id for update;
  if v_estado in ('error', 'sin_usuario', 'recibido') then
    update public.webhook_eventos set intentos = intentos + 1, estado = 'recibido' where id = p_id;
    return true;
  end if;
  return false;
end $$;

create function public.fs_marcar_evento(p_id text, p_estado text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.webhook_eventos set estado = p_estado, procesado_en = now() where id = p_id;
end $$;

-- Guarda el estado real de una licencia (pedido a la API de Freemius). Encuentra a la persona, en este orden:
-- la que ya tenía esta licencia, la que ya pagó antes con ese usuario de Freemius, o la cuenta con ese correo
-- (el pago se abre con el correo de la cuenta y sin dejar cambiarlo). Devuelve 'ok' o 'sin_usuario'.
create function public.fs_guardar_suscripcion(
  p_licencia bigint, p_fs_usuario bigint, p_correo text, p_plan bigint, p_es_pro boolean, p_ciclo text,
  p_vence timestamptz, p_licencia_cancelada boolean, p_renovacion_cancelada boolean, p_proximo_pago timestamptz
) returns text
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select usuario_id into v from public.suscripciones where licencia_id = p_licencia;
  if v is null then
    select usuario_id into v from public.suscripciones where fs_usuario_id = p_fs_usuario order by actualizado_en desc limit 1;
  end if;
  if v is null and p_correo is not null then
    select id into v from auth.users where lower(email) = lower(btrim(p_correo)) limit 1;
  end if;
  if v is null then return 'sin_usuario'; end if;

  insert into public.suscripciones as s (
    licencia_id, usuario_id, fs_usuario_id, plan_id, es_pro, ciclo, vence_en, licencia_cancelada, renovacion_cancelada, proximo_pago
  ) values (
    p_licencia, v, p_fs_usuario, p_plan, p_es_pro, p_ciclo, p_vence, p_licencia_cancelada, p_renovacion_cancelada, p_proximo_pago
  )
  on conflict (licencia_id) do update set
    fs_usuario_id = excluded.fs_usuario_id, plan_id = excluded.plan_id, es_pro = excluded.es_pro, ciclo = excluded.ciclo,
    vence_en = excluded.vence_en, licencia_cancelada = excluded.licencia_cancelada,
    renovacion_cancelada = excluded.renovacion_cancelada, proximo_pago = excluded.proximo_pago, actualizado_en = now();
  return 'ok';
end $$;

-- La licencia ya no existe en Freemius.
create function public.fs_borrar_suscripcion(p_licencia bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.suscripciones where licencia_id = p_licencia;
end $$;

-- ---------- La persona ----------

-- Su suscripción más relevante: la vigente que vence más tarde o, si no hay, la última.
create function public.mi_suscripcion() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  return (
    select jsonb_build_object(
      'licencia_id', s.licencia_id::text, 'ciclo', s.ciclo, 'vence_en', s.vence_en, 'vigente', public.suscripcion_vigente(s),
      'renovacion_cancelada', s.renovacion_cancelada, 'proximo_pago', s.proximo_pago
    )
    from public.suscripciones s
    where s.usuario_id = v and s.es_pro
    order by public.suscripcion_vigente(s) desc, s.vence_en desc nulls first, s.actualizado_en desc
    limit 1
  );
end $$;

-- ---------- Administración: los conteos incluyen a quien paga ----------

create or replace function public.admin_resumen() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_pagando bigint;
begin
  perform public.exigir_admin();
  select count(distinct s.usuario_id) into v_pagando
  from public.suscripciones s join public.cuentas c on c.id = s.usuario_id
  where c.rol <> 'admin' and public.suscripcion_vigente(s);
  return jsonb_build_object(
    'usuarios', (select count(*) from public.cuentas),
    'en_prueba', (select count(*) from public.cuentas where rol <> 'admin' and prueba_hasta > now()),
    'pagando', v_pagando,
    'gratis', (select count(*) from public.cuentas c where rol <> 'admin' and public.plan_actual(c.id) = 'gratis'),
    'admins', (select count(*) from public.cuentas where rol = 'admin'),
    'nuevos_7_dias', (select count(*) from public.cuentas where creado_en > now() - interval '7 days'),
    'nuevos_30_dias', (select count(*) from public.cuentas where creado_en > now() - interval '30 days'),
    'activos_7_dias', (select count(distinct usuario_id) from public.movimientos where creado_en > now() - interval '7 days'),
    'lista_espera', (select count(*) from public.lista_espera),
    'avisos_sin_usuario', (select count(*) from public.webhook_eventos where estado in ('sin_usuario', 'error')),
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

create or replace function public.admin_usuarios(p_busqueda text, p_pagina integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  r jsonb;
  b text := replace(replace(coalesce(p_busqueda, ''), '%', ''), '_', '');
begin
  perform public.exigir_admin();
  with filtro as (
    select u.id, u.email, p.nombre, c.rol, c.prueba_hasta, c.creado_en, public.plan_actual(c.id) plan,
           exists (select 1 from public.suscripciones s where s.usuario_id = c.id and public.suscripcion_vigente(s)) pagando,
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

revoke all on function public.suscripcion_vigente(public.suscripciones) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'fs_registrar_evento(text,text,bigint)', 'fs_marcar_evento(text,text)', 'fs_borrar_suscripcion(bigint)',
    'fs_guardar_suscripcion(bigint,bigint,text,bigint,boolean,text,timestamptz,boolean,boolean,timestamptz)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
revoke all on function public.mi_suscripcion() from public, anon;
grant execute on function public.mi_suscripcion() to authenticated;

-- Límite de "Mi cuenta" con una acción más: cancelar la renovación (5 por hora, llama a la API de Freemius).
create or replace function public.consumir_limite_cuenta(p_accion text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v uuid := public.exigir_sesion();
begin
  if p_accion = 'correo' then return public.consumir_limite('correo:' || v::text, 5, 3600); end if;
  if p_accion = 'contrasena' then return public.consumir_limite('contrasena:' || v::text, 10, 900); end if;
  if p_accion = 'pago' then return public.consumir_limite('pago:' || v::text, 5, 3600); end if;
  raise exception 'Acción desconocida' using errcode = '22023';
end $$;
