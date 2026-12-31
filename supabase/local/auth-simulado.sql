-- Solo para pruebas y desarrollo local (PGlite). En Supabase el esquema auth ya existe y es mucho más completo.
-- Imita lo mínimo que usan las migraciones: la tabla de usuarios y auth.uid().
create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);

-- Igual que en Supabase: el id de quien llama sale del JWT que PostgREST pone en la sesión.
create or replace function auth.uid()
returns uuid
language sql
stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

grant usage on schema auth to anon, authenticated, service_role;

-- Columnas de auth.users que usa el panel de administración.
alter table auth.users add column if not exists created_at timestamptz not null default now();
alter table auth.users add column if not exists last_sign_in_at timestamptz;
