-- Avisos de la mesa: cada mensaje, evento (menos el uso de IA) o turno nuevo manda un "mesa" por el canal
-- privado "sala:<campania_id>". El cliente no recibe datos por acá: al oírlo recarga el estado completo con RLS.
-- Sale solo si la transacción se confirma. En los tests con PGlite no existe realtime y esta migración no hace nada.
do $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return;
  end if;
  create function public.avisar_mesa() returns trigger
  language plpgsql security definer set search_path = public as $f$
  begin
    perform realtime.send(jsonb_build_object('tabla', tg_table_name), 'mesa', 'sala:' || new.campania_id, true);
    return null;
  end
  $f$;
  create trigger mensaje_avisa after insert on mensaje for each row execute function avisar_mesa();
  create trigger evento_avisa after insert on evento for each row
    when (new.tipo <> 'uso_ia') execute function avisar_mesa();
  create trigger turno_avisa after insert on turno for each row execute function avisar_mesa();
end $$;
