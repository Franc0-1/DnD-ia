-- Lo que suman los objetos que lleva un personaje, según objeto.datos.bonos:
-- "ca", "salvaciones" y "pruebas" se suman; un atributo ("fue": 25) fija un mínimo para ese atributo.
create or replace function magia(pid uuid) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'ca', coalesce(sum((o.datos->'bonos'->>'ca')::int), 0),
    'salvaciones', coalesce(sum((o.datos->'bonos'->>'salvaciones')::int), 0),
    'pruebas', coalesce(sum((o.datos->'bonos'->>'pruebas')::int), 0),
    'fue', max((o.datos->'bonos'->>'fue')::int),
    'des', max((o.datos->'bonos'->>'des')::int),
    'con', max((o.datos->'bonos'->>'con')::int),
    'intel', max((o.datos->'bonos'->>'intel')::int),
    'sab', max((o.datos->'bonos'->>'sab')::int),
    'car', max((o.datos->'bonos'->>'car')::int))
  from inventario i join objeto o on o.id = i.objeto_id
  where i.personaje_id = pid
$$;
