-- Lo que tiene encima un enemigo en la pelea: sorprendido, un conjuro que lo frena, una maniobra…
alter table participante add column if not exists efectos jsonb not null default '{}';

-- Dos tiradas nuevas: el daño de un área (una sola tirada para todos) y decidir si se usa la reacción ante un golpe.
alter table tirada drop constraint if exists tirada_tipo_check;
alter table tirada add constraint tirada_tipo_check check (tipo in ('prueba', 'ataque', 'danio', 'salvacion',
  'dado_golpe', 'concentracion', 'dado', 'concurso', 'muerte', 'iniciativa', 'area', 'reaccion'));

-- Al soltar la concentración se termina lo que ese conjuro le daba a cada uno.
create or replace function soltar_conjuros() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  suyo jsonb := jsonb_build_object('conjuros',
    jsonb_build_array(jsonb_build_object('de', old.id, 'concentracion', true)));
begin
  update personaje p set efectos = jsonb_set(p.efectos, '{conjuros}', coalesce((
      select jsonb_agg(x) from jsonb_array_elements(p.efectos->'conjuros') x
      where not x @> jsonb_build_object('de', old.id, 'concentracion', true)), '[]'))
    where p.campania_id = old.campania_id and p.efectos @> suyo;
  update participante p set efectos = jsonb_set(p.efectos, '{conjuros}', coalesce((
      select jsonb_agg(x) from jsonb_array_elements(p.efectos->'conjuros') x
      where not x @> jsonb_build_object('de', old.id, 'concentracion', true)), '[]'))
    from combate c where c.id = p.combate_id and c.campania_id = old.campania_id and c.estado = 'activo'
      and p.efectos @> suyo;
  return null;
end $$;
revoke all on function soltar_conjuros() from public, authenticated;

drop trigger if exists personaje_suelta_conjuros on personaje;
create trigger personaje_suelta_conjuros after update of concentracion on personaje
  for each row when (old.concentracion is not null and old.concentracion is distinct from new.concentracion)
  execute function soltar_conjuros();

-- Los modificadores de Inteligencia y Carisma que faltaban (SRD 5.1), para tirar las salvaciones de los enemigos.
-- El de Constitución sale de sus dados de golpe.
update monstruo m set datos = m.datos || jsonb_build_object('intel', v.intel, 'car', v.car)
from (values
  ('kobold', -1, -1), ('cultista', 0, 0), ('guardia', 0, 0), ('rata-gigante', -4, -3), ('bandido', 0, 0),
  ('caballo-de-monta', -4, -2), ('pantera', -4, -2), ('serpiente-constrictora', -5, -4), ('lobo', -4, -2),
  ('zombi', -4, -3), ('esqueleto', -2, -3), ('goblin', 0, -1), ('jabali', -4, -3), ('hobgoblin', 0, -1),
  ('maton', 0, 0), ('orco', -2, 0), ('oso-negro', -4, -2), ('cocodrilo', -4, -3), ('gnoll', -2, -2),
  ('aguila-gigante', -1, 0), ('osgo', -1, -1), ('arania-gigante', -4, -3), ('tigre', -4, -1),
  ('oso-pardo', -4, -2), ('lobo-terrible', -4, -2), ('necrofago', -2, -2), ('ogro', -3, -2)
) as v(slug, intel, car)
where m.slug = v.slug;
