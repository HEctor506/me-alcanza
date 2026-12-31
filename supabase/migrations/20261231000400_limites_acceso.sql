-- Límite de peticiones para entrar, registrarse, recuperar la contraseña y reenviar la confirmación.
--
-- Por qué hace falta: la app habla con Supabase Auth desde el servidor, así que Supabase ve la IP del servidor
-- (Netlify) y no la de cada persona. Sus límites por IP no separan a un atacante del resto: o frenan a todos o
-- a nadie. Aquí se limita con la huella de la persona (HMAC de su IP, como la lista de espera) y con la huella del
-- correo (HMAC del correo): nunca se guardan la IP ni el correo.
--   acceso:<huella>         30 intentos cada 10 minutos (amplio: en universidades y redes móviles se comparte IP)
--   acceso-correo:<huella>  10 intentos cada 10 minutos por correo (adivinar una contraseña o llenar un buzón)
-- Solo el servidor la usa, con la clave secreta.

create function public.consumir_limite_acceso(p_huella text, p_correo text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_huella is null or p_huella !~ '^[0-9a-f]{40}$' or (p_correo is not null and p_correo !~ '^[0-9a-f]{40}$') then
    raise exception 'Huella inválida' using errcode = '22023';
  end if;
  if not public.consumir_limite('acceso:' || p_huella, 30, 600) then return false; end if;
  return p_correo is null or public.consumir_limite('acceso-correo:' || p_correo, 10, 600);
end $$;

revoke all on function public.consumir_limite_acceso(text, text) from public, anon, authenticated;
grant execute on function public.consumir_limite_acceso(text, text) to service_role;
