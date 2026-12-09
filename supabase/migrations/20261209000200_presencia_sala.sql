-- Presencia en el lobby: canal privado de Realtime "sala:<campania_id>", solo para miembros de la campaña.
-- El schema realtime lo crea Supabase; en los tests con PGlite no existe y esta migración no hace nada.
do $$
begin
  if to_regclass('realtime.messages') is null then
    return;
  end if;
  create function public.es_miembro_de_canal(topico text) returns boolean
  language sql stable security definer set search_path = public as $f$
    select case
      when topico ~ '^sala:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then es_miembro(substr(topico, 6)::uuid)
      else false
    end
  $f$;
  -- Leer: todo el canal (Realtime revisa la lectura con extension 'broadcast' al entrar). Escribir: solo la presencia.
  create policy sala_ver on realtime.messages for select to authenticated
    using (public.es_miembro_de_canal(realtime.topic()));
  create policy sala_presencia_anunciar on realtime.messages for insert to authenticated
    with check (extension = 'presence' and public.es_miembro_de_canal(realtime.topic()));
end $$;
