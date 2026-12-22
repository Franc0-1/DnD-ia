-- Una tirada que no se puede perder (la concentración, una trampa) espera su lugar en vez de pisar a la pendiente.
alter table tirada drop constraint if exists tirada_estado_check;
alter table tirada add constraint tirada_estado_check
  check (estado in ('pendiente', 'espera', 'hecha', 'cancelada'));

-- Al resolverse o cancelarse la pendiente, pasa la que espera hace más.
create or replace function pasar_tirada_en_espera() returns trigger
language plpgsql set search_path = public as $$
begin
  update tirada set estado = 'pendiente', updated_at = now()
  where id = (select id from tirada where personaje_id = new.personaje_id and estado = 'espera'
    order by created_at, id limit 1)
    and not exists (select 1 from tirada where personaje_id = new.personaje_id and estado = 'pendiente');
  return null;
end $$;

create or replace trigger tirada_en_espera after update of estado on tirada
  for each row when (old.estado = 'pendiente' and new.estado in ('hecha', 'cancelada'))
  execute function pasar_tirada_en_espera();
