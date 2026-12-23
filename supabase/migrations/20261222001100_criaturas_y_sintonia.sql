-- Criaturas que se invocan (familiares, animales, insectos gigantes, elementales, feéricos, celestiales y objetos
-- animados) y el límite de tres objetos mágicos sintonizados. Los números de las criaturas son del SRD 5.1 (CC-BY-4.0).

insert into monstruo (slug, nombre, vd, tipo, datos) values
  ('arania', 'Araña', 0, 'bestia',
    '{"pv":1,"dados_pv":"1d4-1","ca":12,"iniciativa":2,"velocidad":20,"fue":-4,"des":2,"intel":-5,"sab":0,"car":-4,"percepcion":2,"tamanio":"pequeno","vision_oscuridad":30,"ataque":{"nombre":"Mordisco","bono":4,"danio":"1","tipo":"perforante"},"ataques":[{"nombre":"Mordisco","bono":4,"danio":"1","tipo":"perforante","salva":{"atributo":"con","cd":9,"danio":"1d4","tipo":"veneno"}}]}'),
  ('buho', 'Búho', 0, 'bestia',
    '{"pv":1,"dados_pv":"1d4-1","ca":11,"iniciativa":1,"velocidad":5,"fue":-4,"des":1,"intel":-4,"sab":1,"car":-2,"percepcion":3,"tamanio":"pequeno","velocidad_vuelo":60,"vision_oscuridad":120,"ataque":{"nombre":"Garras","bono":3,"danio":"1","tipo":"cortante"},"ataques":[{"nombre":"Garras","bono":3,"danio":"1","tipo":"cortante"}],"escurridizo":true}'),
  ('caballo-de-mar', 'Caballo de mar', 0, 'bestia',
    '{"pv":1,"dados_pv":"1d4-1","ca":11,"iniciativa":1,"velocidad":20,"fue":-5,"des":1,"intel":-5,"sab":0,"car":-4,"percepcion":0,"tamanio":"pequeno","velocidad_nado":20,"ataque":{"nombre":"Empujón","bono":0,"danio":"0","tipo":"contundente"},"ataques":[{"nombre":"Empujón","bono":0,"danio":"0","tipo":"contundente"}]}'),
  ('cangrejo', 'Cangrejo', 0, 'bestia',
    '{"pv":2,"dados_pv":"1d4","ca":11,"iniciativa":0,"velocidad":20,"fue":-4,"des":0,"intel":-5,"sab":-1,"car":-4,"percepcion":-1,"tamanio":"pequeno","velocidad_nado":20,"ataque":{"nombre":"Pinza","bono":0,"danio":"1","tipo":"contundente"},"ataques":[{"nombre":"Pinza","bono":0,"danio":"1","tipo":"contundente"}]}'),
  ('comadreja', 'Comadreja', 0, 'bestia',
    '{"pv":1,"dados_pv":"1d4-1","ca":13,"iniciativa":3,"velocidad":30,"fue":-4,"des":3,"intel":-4,"sab":1,"car":-4,"percepcion":3,"tamanio":"pequeno","ataque":{"nombre":"Mordisco","bono":5,"danio":"1","tipo":"perforante"},"ataques":[{"nombre":"Mordisco","bono":5,"danio":"1","tipo":"perforante"}]}'),
  ('cuervo', 'Cuervo', 0, 'bestia',
    '{"pv":1,"dados_pv":"1d4-1","ca":12,"iniciativa":2,"velocidad":10,"fue":-4,"des":2,"intel":-4,"sab":1,"car":-2,"percepcion":3,"tamanio":"pequeno","velocidad_vuelo":50,"ataque":{"nombre":"Picotazo","bono":4,"danio":"1","tipo":"perforante"},"ataques":[{"nombre":"Picotazo","bono":4,"danio":"1","tipo":"perforante"}]}'),
  ('gato', 'Gato', 0, 'bestia',
    '{"pv":2,"dados_pv":"1d4","ca":12,"iniciativa":2,"velocidad":40,"fue":-4,"des":2,"intel":-4,"sab":1,"car":-2,"percepcion":3,"tamanio":"pequeno","ataque":{"nombre":"Garras","bono":0,"danio":"1","tipo":"cortante"},"ataques":[{"nombre":"Garras","bono":0,"danio":"1","tipo":"cortante"}]}'),
  ('halcon', 'Halcón', 0, 'bestia',
    '{"pv":1,"dados_pv":"1d4-1","ca":13,"iniciativa":3,"velocidad":10,"fue":-3,"des":3,"intel":-4,"sab":2,"car":-2,"percepcion":4,"tamanio":"pequeno","velocidad_vuelo":60,"ataque":{"nombre":"Garras","bono":5,"danio":"1","tipo":"cortante"},"ataques":[{"nombre":"Garras","bono":5,"danio":"1","tipo":"cortante"}]}'),
  ('lagarto', 'Lagarto', 0, 'bestia',
    '{"pv":2,"dados_pv":"1d4","ca":10,"iniciativa":0,"velocidad":20,"fue":-4,"des":0,"intel":-5,"sab":-1,"car":-4,"percepcion":-1,"tamanio":"pequeno","vision_oscuridad":30,"ataque":{"nombre":"Mordisco","bono":0,"danio":"1","tipo":"perforante"},"ataques":[{"nombre":"Mordisco","bono":0,"danio":"1","tipo":"perforante"}]}'),
  ('murcielago', 'Murciélago', 0, 'bestia',
    '{"pv":1,"dados_pv":"1d4-1","ca":12,"iniciativa":2,"velocidad":5,"fue":-4,"des":2,"intel":-4,"sab":1,"car":-3,"percepcion":1,"tamanio":"pequeno","velocidad_vuelo":30,"ataque":{"nombre":"Mordisco","bono":0,"danio":"1","tipo":"perforante"},"ataques":[{"nombre":"Mordisco","bono":0,"danio":"1","tipo":"perforante"}]}'),
  ('pez', 'Pez', 0, 'bestia',
    '{"pv":1,"dados_pv":"1d4-1","ca":13,"iniciativa":3,"velocidad":40,"fue":-4,"des":3,"intel":-5,"sab":-2,"car":-4,"percepcion":-2,"tamanio":"pequeno","velocidad_nado":40,"vision_oscuridad":60,"ataque":{"nombre":"Mordisco","bono":5,"danio":"1","tipo":"perforante"},"ataques":[{"nombre":"Mordisco","bono":5,"danio":"1","tipo":"perforante"}]}'),
  ('pulpo', 'Pulpo', 0, 'bestia',
    '{"pv":3,"dados_pv":"1d6","ca":12,"iniciativa":2,"velocidad":5,"fue":-3,"des":2,"intel":-4,"sab":0,"car":-3,"percepcion":2,"tamanio":"pequeno","velocidad_nado":30,"vision_oscuridad":30,"ataque":{"nombre":"Tentáculos","bono":4,"danio":"1","tipo":"contundente"},"ataques":[{"nombre":"Tentáculos","bono":4,"danio":"1","tipo":"contundente","agarra":true}]}'),
  ('rana', 'Rana', 0, 'bestia',
    '{"pv":1,"dados_pv":"1d4-1","ca":11,"iniciativa":1,"velocidad":20,"fue":-5,"des":1,"intel":-5,"sab":-1,"car":-4,"percepcion":1,"tamanio":"pequeno","velocidad_nado":20,"vision_oscuridad":30,"ataque":{"nombre":"Empujón","bono":0,"danio":"0","tipo":"contundente"},"ataques":[{"nombre":"Empujón","bono":0,"danio":"0","tipo":"contundente"}]}'),
  ('rata', 'Rata', 0, 'bestia',
    '{"pv":1,"dados_pv":"1d4-1","ca":10,"iniciativa":0,"velocidad":20,"fue":-4,"des":0,"intel":-4,"sab":0,"car":-3,"percepcion":0,"tamanio":"pequeno","vision_oscuridad":30,"ataque":{"nombre":"Mordisco","bono":0,"danio":"1","tipo":"perforante"},"ataques":[{"nombre":"Mordisco","bono":0,"danio":"1","tipo":"perforante"}]}'),
  ('serpiente-venenosa', 'Serpiente venenosa', 0.125, 'bestia',
    '{"pv":2,"dados_pv":"1d4","ca":13,"iniciativa":3,"velocidad":30,"fue":-4,"des":3,"intel":-5,"sab":0,"car":-4,"percepcion":0,"tamanio":"pequeno","velocidad_nado":30,"ataque":{"nombre":"Mordisco","bono":5,"danio":"1","tipo":"perforante"},"ataques":[{"nombre":"Mordisco","bono":5,"danio":"1","tipo":"perforante","salva":{"atributo":"con","cd":10,"danio":"2d4","tipo":"veneno","siPasa":"mitad"}}]}'),
  ('pseudodragon', 'Pseudodragón', 0.25, 'dragón',
    '{"pv":7,"dados_pv":"2d4+2","ca":13,"iniciativa":2,"velocidad":15,"fue":-2,"des":2,"intel":0,"sab":1,"car":0,"percepcion":3,"tamanio":"pequeno","velocidad_vuelo":60,"vision_oscuridad":60,"resiste_magia":true,"ataque":{"nombre":"Aguijón","bono":4,"danio":"1d4+2","tipo":"perforante"},"ataques":[{"nombre":"Aguijón","bono":4,"danio":"1d4+2","tipo":"perforante","salva":{"atributo":"con","cd":11,"condicion":"envenenado","dura":"minuto"}},{"nombre":"Mordisco","bono":4,"danio":"1d4+2","tipo":"perforante"}]}'),
  ('ciempies-gigante', 'Ciempiés gigante', 0.25, 'bestia',
    '{"pv":4,"dados_pv":"1d6+1","ca":13,"iniciativa":2,"velocidad":30,"fue":-3,"des":2,"intel":-5,"sab":-2,"car":-4,"percepcion":-2,"tamanio":"pequeno","ataque":{"nombre":"Mordisco","bono":4,"danio":"1d4+2","tipo":"perforante"},"ataques":[{"nombre":"Mordisco","bono":4,"danio":"1d4+2","tipo":"perforante","salva":{"atributo":"con","cd":11,"danio":"3d6","tipo":"veneno"}}]}'),
  ('avispa-gigante', 'Avispa gigante', 0.5, 'bestia',
    '{"pv":13,"dados_pv":"3d8","ca":12,"iniciativa":2,"velocidad":10,"fue":0,"des":2,"intel":-5,"sab":0,"car":-4,"percepcion":0,"tamanio":"mediano","velocidad_vuelo":50,"velocidad_nado":50,"ataque":{"nombre":"Aguijón","bono":4,"danio":"1d6+2","tipo":"perforante"},"ataques":[{"nombre":"Aguijón","bono":4,"danio":"1d6+2","tipo":"perforante","salva":{"atributo":"con","cd":11,"danio":"3d6","tipo":"veneno","siPasa":"mitad"}}]}'),
  ('escorpion-gigante', 'Escorpión gigante', 3, 'bestia',
    '{"pv":52,"dados_pv":"7d10+14","ca":15,"iniciativa":1,"velocidad":40,"fue":2,"des":1,"intel":-5,"sab":-1,"car":-4,"percepcion":-1,"tamanio":"grande","ataque":{"nombre":"Pinza","bono":4,"danio":"1d8+2","tipo":"contundente"},"ataques":[{"nombre":"Pinza","bono":4,"danio":"1d8+2","tipo":"contundente","agarra":true},{"nombre":"Aguijón","bono":4,"danio":"1d10+2","tipo":"perforante","salva":{"atributo":"con","cd":12,"danio":"4d10","tipo":"veneno","siPasa":"mitad"}}],"golpes":[0,0,1]}'),
  ('oso-polar', 'Oso polar', 2, 'bestia',
    '{"pv":42,"dados_pv":"5d10+15","ca":12,"iniciativa":0,"velocidad":40,"fue":5,"des":0,"intel":-4,"sab":1,"car":-2,"percepcion":3,"tamanio":"grande","velocidad_nado":30,"ataque":{"nombre":"Garras","bono":7,"danio":"2d6+5","tipo":"cortante"},"ataques":[{"nombre":"Garras","bono":7,"danio":"2d6+5","tipo":"cortante"},{"nombre":"Mordisco","bono":7,"danio":"1d8+5","tipo":"perforante"}],"golpes":[1,0]}'),
  ('rinoceronte', 'Rinoceronte', 2, 'bestia',
    '{"pv":45,"dados_pv":"6d10+12","ca":11,"iniciativa":-1,"velocidad":40,"fue":5,"des":-1,"intel":-4,"sab":1,"car":-2,"percepcion":1,"tamanio":"grande","ataque":{"nombre":"Cornada","bono":7,"danio":"2d8+5","tipo":"contundente"},"ataques":[{"nombre":"Cornada","bono":7,"danio":"2d8+5","tipo":"contundente"}]}'),
  ('alce-gigante', 'Alce gigante', 2, 'bestia',
    '{"pv":42,"dados_pv":"5d12+10","ca":14,"iniciativa":3,"velocidad":60,"fue":4,"des":3,"intel":-2,"sab":2,"car":0,"percepcion":4,"tamanio":"enorme","ataque":{"nombre":"Topetazo","bono":6,"danio":"2d6+4","tipo":"contundente"},"ataques":[{"nombre":"Topetazo","bono":6,"danio":"2d6+4","tipo":"contundente","alcance":10}]}'),
  ('mamut', 'Mamut', 6, 'bestia',
    '{"pv":126,"dados_pv":"11d12+55","ca":13,"iniciativa":-1,"velocidad":40,"fue":7,"des":-1,"intel":-4,"sab":0,"car":-2,"percepcion":0,"tamanio":"enorme","ataque":{"nombre":"Colmillos","bono":10,"danio":"4d8+7","tipo":"perforante"},"ataques":[{"nombre":"Colmillos","bono":10,"danio":"4d8+7","tipo":"perforante","alcance":10,"salva":{"atributo":"fue","cd":18,"condicion":"derribado","corrio":20}}]}'),
  ('mefito-de-vapor', 'Mefito de vapor', 0.25, 'elemental',
    '{"pv":21,"dados_pv":"6d6","ca":10,"iniciativa":0,"velocidad":30,"fue":-3,"des":0,"intel":0,"sab":0,"car":1,"percepcion":0,"tamanio":"pequeno","velocidad_vuelo":30,"vision_oscuridad":60,"inmunidades":["fuego","veneno"],"inmune_condiciones":["envenenado"],"ataque":{"nombre":"Garras","bono":2,"danio":"1d4","tipo":"cortante"},"ataques":[{"nombre":"Garras","bono":2,"danio":"1d4","tipo":"cortante","extra":{"danio":"1d4","tipo":"fuego"}}],"poderes":[{"nombre":"Aliento de vapor","forma":"cono","pies":15,"atributo":"des","cd":10,"danio":"1d8","tipo":"fuego","siPasa":"mitad","recarga":6}]}'),
  ('mefito-de-hielo', 'Mefito de hielo', 0.5, 'elemental',
    '{"pv":21,"dados_pv":"6d6","ca":11,"iniciativa":1,"velocidad":30,"fue":-2,"des":1,"intel":-1,"sab":0,"car":1,"percepcion":2,"tamanio":"pequeno","velocidad_vuelo":30,"vision_oscuridad":60,"inmunidades":["frio","veneno"],"vulnerabilidades":["contundente","fuego"],"inmune_condiciones":["envenenado"],"ataque":{"nombre":"Garras","bono":3,"danio":"1d4+1","tipo":"cortante"},"ataques":[{"nombre":"Garras","bono":3,"danio":"1d4+1","tipo":"cortante","extra":{"danio":"1d4","tipo":"frio"}}],"poderes":[{"nombre":"Aliento de escarcha","forma":"cono","pies":15,"atributo":"des","cd":10,"danio":"2d4","tipo":"frio","siPasa":"mitad","recarga":6}]}'),
  ('mefito-de-polvo', 'Mefito de polvo', 0.5, 'elemental',
    '{"pv":17,"dados_pv":"5d6","ca":12,"iniciativa":2,"velocidad":30,"fue":-3,"des":2,"intel":-1,"sab":0,"car":0,"percepcion":2,"tamanio":"pequeno","velocidad_vuelo":30,"vision_oscuridad":60,"inmunidades":["veneno"],"vulnerabilidades":["fuego"],"inmune_condiciones":["envenenado"],"ataque":{"nombre":"Garras","bono":4,"danio":"1d4+2","tipo":"cortante"},"ataques":[{"nombre":"Garras","bono":4,"danio":"1d4+2","tipo":"cortante"}],"poderes":[{"nombre":"Aliento cegador","forma":"cono","pies":15,"atributo":"des","cd":10,"condicion":"cegado","dura":"repite","recarga":6}]}'),
  ('azer', 'Azer', 2, 'elemental',
    '{"pv":39,"dados_pv":"6d8+12","ca":15,"iniciativa":1,"velocidad":30,"fue":3,"des":1,"intel":1,"sab":1,"car":0,"percepcion":1,"tamanio":"mediano","inmunidades":["fuego","veneno"],"inmune_condiciones":["envenenado"],"ataque":{"nombre":"Martillo de guerra","bono":5,"danio":"1d8+3","tipo":"contundente"},"ataques":[{"nombre":"Martillo de guerra","bono":5,"danio":"1d8+3","tipo":"contundente","extra":{"danio":"1d6","tipo":"fuego"}}]}'),
  ('perro-intermitente', 'Perro intermitente', 0.25, 'feérico',
    '{"pv":22,"dados_pv":"4d8+4","ca":13,"iniciativa":3,"velocidad":40,"fue":1,"des":3,"intel":0,"sab":1,"car":0,"percepcion":0,"tamanio":"mediano","ataque":{"nombre":"Mordisco","bono":3,"danio":"1d6+1","tipo":"perforante"},"ataques":[{"nombre":"Mordisco","bono":3,"danio":"1d6+1","tipo":"perforante"}],"escurridizo":true}'),
  ('saga-marina', 'Saga marina', 2, 'feérico',
    '{"pv":52,"dados_pv":"7d8+21","ca":14,"iniciativa":1,"velocidad":30,"fue":3,"des":1,"intel":1,"sab":1,"car":1,"percepcion":1,"tamanio":"mediano","velocidad_nado":40,"vision_oscuridad":60,"ataque":{"nombre":"Garras","bono":5,"danio":"2d6+3","tipo":"cortante"},"ataques":[{"nombre":"Garras","bono":5,"danio":"2d6+3","tipo":"cortante"}]}'),
  ('saga-verde', 'Saga verde', 3, 'feérico',
    '{"pv":82,"dados_pv":"11d8+33","ca":17,"iniciativa":1,"velocidad":30,"fue":4,"des":1,"intel":1,"sab":2,"car":2,"percepcion":4,"tamanio":"mediano","vision_oscuridad":60,"ataque":{"nombre":"Garras","bono":6,"danio":"2d8+4","tipo":"cortante"},"ataques":[{"nombre":"Garras","bono":6,"danio":"2d8+4","tipo":"cortante"}]}'),
  ('pegaso', 'Pegaso', 2, 'celestial',
    '{"pv":59,"dados_pv":"7d10+21","ca":12,"iniciativa":2,"velocidad":60,"fue":4,"des":2,"intel":0,"sab":2,"car":1,"percepcion":6,"tamanio":"grande","velocidad_vuelo":90,"ataque":{"nombre":"Cascos","bono":6,"danio":"2d6+4","tipo":"contundente"},"ataques":[{"nombre":"Cascos","bono":6,"danio":"2d6+4","tipo":"contundente"}]}'),
  ('couatl', 'Couatl', 4, 'celestial',
    '{"pv":97,"dados_pv":"13d8+39","ca":19,"iniciativa":5,"velocidad":30,"fue":3,"des":5,"intel":4,"sab":5,"car":4,"percepcion":5,"tamanio":"mediano","velocidad_vuelo":90,"resistencias":["radiante"],"inmunidades":["psiquico"],"resiste_armas":true,"ataque":{"nombre":"Mordisco","bono":8,"danio":"1d6+5","tipo":"perforante"},"ataques":[{"nombre":"Mordisco","bono":8,"danio":"1d6+5","tipo":"perforante","salva":{"atributo":"con","cd":13,"condicion":"inconsciente","dura":"minuto"}},{"nombre":"Constricción","bono":6,"danio":"2d6+3","tipo":"contundente","alcance":10,"agarra":true}],"poderes":[{"nombre":"Curar heridas","forma":"uno","alcance":5,"cura":"2d8+4","usos":3,"conjuro":true}]}'),
  ('unicornio', 'Unicornio', 5, 'celestial',
    '{"pv":67,"dados_pv":"9d10+18","ca":12,"iniciativa":2,"velocidad":50,"fue":4,"des":2,"intel":0,"sab":3,"car":3,"percepcion":3,"tamanio":"grande","vision_oscuridad":60,"inmunidades":["veneno"],"inmune_condiciones":["hechizado","paralizado","envenenado"],"resiste_magia":true,"ataque":{"nombre":"Cascos","bono":7,"danio":"2d6+4","tipo":"contundente"},"ataques":[{"nombre":"Cascos","bono":7,"danio":"2d6+4","tipo":"contundente"},{"nombre":"Cuerno","bono":7,"danio":"1d8+4","tipo":"perforante"}],"golpes":[0,1],"poderes":[{"nombre":"Toque curativo","forma":"uno","alcance":5,"cura":"2d8+2","usos":3}]}'),
  ('objeto-diminuto', 'Objeto animado diminuto', 0, 'objeto animado',
    '{"pv":20,"dados_pv":"20","ca":18,"iniciativa":4,"velocidad":30,"fue":-3,"des":4,"intel":-4,"sab":-4,"car":-5,"percepcion":-4,"tamanio":"pequeno","vision_oscuridad":30,"inmunidades":["veneno","psiquico"],"inmune_condiciones":["cegado","hechizado","ensordecido","agotamiento","asustado","paralizado","petrificado","envenenado"],"ataque":{"nombre":"Golpe","bono":8,"danio":"1d4+4","tipo":"contundente"},"ataques":[{"nombre":"Golpe","bono":8,"danio":"1d4+4","tipo":"contundente"}]}'),
  ('objeto-pequenio', 'Objeto animado pequeño', 0, 'objeto animado',
    '{"pv":25,"dados_pv":"25","ca":16,"iniciativa":2,"velocidad":30,"fue":-2,"des":2,"intel":-4,"sab":-4,"car":-5,"percepcion":-4,"tamanio":"pequeno","vision_oscuridad":30,"inmunidades":["veneno","psiquico"],"inmune_condiciones":["cegado","hechizado","ensordecido","agotamiento","asustado","paralizado","petrificado","envenenado"],"ataque":{"nombre":"Golpe","bono":6,"danio":"1d8+2","tipo":"contundente"},"ataques":[{"nombre":"Golpe","bono":6,"danio":"1d8+2","tipo":"contundente"}]}'),
  ('objeto-mediano', 'Objeto animado mediano', 0, 'objeto animado',
    '{"pv":40,"dados_pv":"40","ca":13,"iniciativa":1,"velocidad":30,"fue":0,"des":1,"intel":-4,"sab":-4,"car":-5,"percepcion":-4,"tamanio":"mediano","vision_oscuridad":30,"inmunidades":["veneno","psiquico"],"inmune_condiciones":["cegado","hechizado","ensordecido","agotamiento","asustado","paralizado","petrificado","envenenado"],"ataque":{"nombre":"Golpe","bono":5,"danio":"2d6+1","tipo":"contundente"},"ataques":[{"nombre":"Golpe","bono":5,"danio":"2d6+1","tipo":"contundente"}]}'),
  ('objeto-grande', 'Objeto animado grande', 0, 'objeto animado',
    '{"pv":50,"dados_pv":"50","ca":10,"iniciativa":0,"velocidad":30,"fue":2,"des":0,"intel":-4,"sab":-4,"car":-5,"percepcion":-4,"tamanio":"grande","vision_oscuridad":30,"inmunidades":["veneno","psiquico"],"inmune_condiciones":["cegado","hechizado","ensordecido","agotamiento","asustado","paralizado","petrificado","envenenado"],"ataque":{"nombre":"Golpe","bono":6,"danio":"2d10+2","tipo":"contundente"},"ataques":[{"nombre":"Golpe","bono":6,"danio":"2d10+2","tipo":"contundente"}]}'),
  ('objeto-enorme', 'Objeto animado enorme', 0, 'objeto animado',
    '{"pv":80,"dados_pv":"80","ca":10,"iniciativa":-2,"velocidad":30,"fue":4,"des":-2,"intel":-4,"sab":-4,"car":-5,"percepcion":-4,"tamanio":"enorme","vision_oscuridad":30,"inmunidades":["veneno","psiquico"],"inmune_condiciones":["cegado","hechizado","ensordecido","agotamiento","asustado","paralizado","petrificado","envenenado"],"ataque":{"nombre":"Golpe","bono":8,"danio":"2d12+4","tipo":"contundente"},"ataques":[{"nombre":"Golpe","bono":8,"danio":"2d12+4","tipo":"contundente"}]}')
on conflict (slug) do nothing;

-- Al soltar la concentración, además, se van las criaturas que ese conjuro había traído a la pelea (el elemental no:
-- se queda y deja de obedecer).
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
  update participante p set
      pv_actual = case when p.efectos->'aliado'->>'conjuro' = 'Conjurar elemental' then p.pv_actual else 0 end,
      efectos = case when p.efectos->'aliado'->>'conjuro' = 'Conjurar elemental' then p.efectos - 'aliado' else p.efectos end
    from combate c where c.id = p.combate_id and c.campania_id = old.campania_id and c.estado = 'activo'
      and p.efectos @> jsonb_build_object('aliado', jsonb_build_object('dueno', old.id, 'concentracion', true));
  return null;
end $$;

-- Sintonía: lo que la pide no hace nada hasta que su dueño se sintoniza, y cada uno puede con tres.
alter table inventario add column sintonizado boolean not null default false;

update objeto set datos = datos || jsonb_build_object('sintonia', true,
    'sintonia_de_lanzador', (datos->>'efecto') ilike '%(sintonía de lanzador%')
  where datos->>'efecto' ilike '%(sintonía%';

-- Los que ya los llevaban siguen igual: quedan sintonizados con los primeros tres, antes los que dan números.
update inventario i set sintonizado = true
from (
  select x.personaje_id, x.objeto_id,
    row_number() over (partition by x.personaje_id
      order by (jsonb_typeof(o.datos->'bonos') = 'object') desc nulls last, o.nombre) as n
  from inventario x join objeto o on o.id = x.objeto_id
  where (o.datos->>'sintonia')::boolean
) v
where v.personaje_id = i.personaje_id and v.objeto_id = i.objeto_id and v.n <= 3;

-- Lo que suman los objetos mágicos que lleva: los que piden sintonía, solo si la tiene.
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
    and (i.sintonizado or not coalesce((o.datos->>'sintonia')::boolean, false))
$$;
