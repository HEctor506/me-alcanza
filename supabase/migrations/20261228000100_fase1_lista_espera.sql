-- Fase 1: lista de espera, eventos de la landing y límite de peticiones.
--
-- Nadie accede a estas tablas desde el navegador: tienen RLS sin políticas y sin permisos
-- para anon/authenticated. El servidor solo puede usar las dos funciones del final.

create table public.lista_espera (
  id uuid primary key default gen_random_uuid(),
  correo text not null unique
    check (correo = lower(btrim(correo)) and length(correo) between 6 and 254 and correo like '%_@_%._%'),
  origen text check (origen ~ '^[a-z0-9_-]{1,40}$'),
  version_privacidad text not null check (length(version_privacidad) between 1 and 40),
  aceptado_en timestamptz not null default now(),
  avisado_en timestamptz
);
comment on table public.lista_espera is 'Correos que pidieron aviso del lanzamiento, con la versión de privacidad que aceptaron.';

create table public.eventos (
  id bigint generated always as identity primary key,
  nombre text not null check (nombre in ('visita', 'demo_usada', 'lista_espera')),
  origen text check (origen ~ '^[a-z0-9_-]{1,40}$'),
  creado_en timestamptz not null default now()
);
create index eventos_nombre_fecha on public.eventos (nombre, creado_en);
comment on table public.eventos is 'Conteo anónimo: sin IP, sin cookies, sin montos.';

create table public.limites_peticiones (
  clave text not null check (length(clave) between 1 and 120),
  ventana timestamptz not null,
  conteo integer not null default 1,
  primary key (clave, ventana)
);
create index limites_peticiones_ventana on public.limites_peticiones (ventana);
comment on table public.limites_peticiones is 'Clave = huella HMAC de la IP. Se borra pasadas 24 horas.';

alter table public.lista_espera enable row level security;
alter table public.eventos enable row level security;
alter table public.limites_peticiones enable row level security;

revoke all on public.lista_espera, public.eventos, public.limites_peticiones from anon, authenticated;

-- Suma una petición y dice si todavía está dentro del límite.
create function public.consumir_limite(p_clave text, p_maximo integer, p_segundos integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ventana timestamptz := to_timestamp(floor(extract(epoch from now()) / p_segundos) * p_segundos);
  v_conteo integer;
begin
  delete from public.limites_peticiones where ventana < now() - interval '24 hours';

  insert into public.limites_peticiones as l (clave, ventana)
  values (p_clave, v_ventana)
  on conflict (clave, ventana) do update set conteo = l.conteo + 1
  returning l.conteo into v_conteo;

  return v_conteo <= p_maximo;
end;
$$;

-- Devuelve 'ok' o 'limite'. No revela si el correo ya estaba registrado.
-- El límite es amplio porque en universidades y redes móviles mucha gente comparte IP.
create function public.registrar_en_lista_espera(
  p_correo text, p_origen text, p_version_privacidad text, p_huella text
) returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.consumir_limite('lista:' || p_huella, 20, 600) then
    return 'limite';
  end if;

  insert into public.lista_espera (correo, origen, version_privacidad)
  values (lower(btrim(p_correo)), p_origen, p_version_privacidad)
  on conflict (correo) do nothing;

  if found then
    insert into public.eventos (nombre, origen) values ('lista_espera', p_origen);
  end if;
  return 'ok';
end;
$$;

create function public.registrar_evento(p_nombre text, p_origen text, p_huella text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.consumir_limite('evento:' || p_huella, 120, 600) then
    return 'limite';
  end if;
  insert into public.eventos (nombre, origen) values (p_nombre, p_origen);
  return 'ok';
end;
$$;

revoke all on function public.consumir_limite(text, integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.registrar_en_lista_espera(text, text, text, text) from public, anon, authenticated;
revoke all on function public.registrar_evento(text, text, text) from public, anon, authenticated;
grant execute on function public.registrar_en_lista_espera(text, text, text, text) to service_role;
grant execute on function public.registrar_evento(text, text, text) to service_role;
