-- Condiciones de los personajes (envenenado, derribado…): las de los enemigos ya van en participante.
alter table personaje add column condiciones text[] not null default '{}';

-- El conjuro que está sosteniendo (null si ninguno): al recibir daño tira Constitución para no perderlo.
alter table personaje add column concentracion text;

-- Rasgos de clase: usos gastados de cada uno ({"furia": 1, "ki": 3}; el máximo sale de la clase y el nivel)
-- y lo que tiene activo (furia, forma salvaje, la inspiración bárdica que le dieron…).
alter table personaje add column recursos jsonb not null default '{}';
alter table personaje add column efectos jsonb not null default '{}';

-- Condiciones que se van solas al terminar el turno de alguien (el aturdimiento del golpe del monje).
alter table combate add column expiran jsonb not null default '[]';

-- Tiradas nuevas que hace el jugador desde su panel: el dado de golpe del descanso corto, la de concentración
-- y los dados de un rasgo (el segundo aliento, la suerte del oscuro…).
alter table tirada drop constraint tirada_tipo_check;
alter table tirada add constraint tirada_tipo_check
  check (tipo in ('prueba','ataque','danio','salvacion','dado_golpe','concentracion','dado','concurso'));

-- Sabiduría de los muertos vivientes, para su salvación cuando un clérigo los expulsa.
update monstruo set datos = datos || '{"sab": -1}' where slug = 'esqueleto';
update monstruo set datos = datos || '{"sab": -2}' where slug = 'zombi';
update monstruo set datos = datos || '{"sab": 0}' where slug = 'necrofago';

-- Bestias del SRD 5.1 (CC-BY-4.0) para la forma salvaje del druida (y para encuentros).
-- velocidad_vuelo / velocidad_nado: las que vuelan o nadan piden más nivel de druida.
insert into monstruo (slug, nombre, vd, tipo, datos) values
  ('caballo-de-monta', 'Caballo de monta', 0.25, 'bestia',
    '{"pv":13,"dados_pv":"2d10+2","ca":10,"iniciativa":0,"velocidad":60,"ataque":{"nombre":"Cascos","bono":2,"danio":"2d4+3","tipo":"contundente"}}'),
  ('pantera', 'Pantera', 0.25, 'bestia',
    '{"pv":13,"dados_pv":"3d8","ca":12,"iniciativa":2,"velocidad":50,"ataque":{"nombre":"Mordisco","bono":4,"danio":"1d6+2","tipo":"perforante"}}'),
  ('serpiente-constrictora', 'Serpiente constrictora', 0.25, 'bestia',
    '{"pv":13,"dados_pv":"2d10+2","ca":12,"iniciativa":2,"velocidad_nado":30,"ataque":{"nombre":"Mordisco","bono":4,"danio":"1d6+2","tipo":"perforante"}}'),
  ('oso-negro', 'Oso negro', 0.5, 'bestia',
    '{"pv":19,"dados_pv":"3d8+6","ca":11,"iniciativa":0,"velocidad":40,"ataque":{"nombre":"Garras","bono":3,"danio":"2d4+2","tipo":"cortante"}}'),
  ('cocodrilo', 'Cocodrilo', 0.5, 'bestia',
    '{"pv":19,"dados_pv":"3d10+3","ca":12,"iniciativa":0,"velocidad":20,"velocidad_nado":30,"ataque":{"nombre":"Mordisco","bono":4,"danio":"1d10+2","tipo":"perforante"}}'),
  ('lobo-terrible', 'Lobo terrible', 1, 'bestia',
    '{"pv":37,"dados_pv":"5d10+10","ca":14,"iniciativa":2,"velocidad":50,"ataque":{"nombre":"Mordisco","bono":5,"danio":"2d6+3","tipo":"perforante"}}'),
  ('oso-pardo', 'Oso pardo', 1, 'bestia',
    '{"pv":34,"dados_pv":"4d10+12","ca":11,"iniciativa":0,"velocidad":40,"ataque":{"nombre":"Garras","bono":6,"danio":"2d6+4","tipo":"cortante"}}'),
  ('tigre', 'Tigre', 1, 'bestia',
    '{"pv":37,"dados_pv":"5d10+10","ca":12,"iniciativa":2,"velocidad":40,"ataque":{"nombre":"Garra","bono":5,"danio":"1d8+3","tipo":"cortante"}}'),
  ('aguila-gigante', 'Águila gigante', 1, 'bestia',
    '{"pv":26,"dados_pv":"4d10+4","ca":13,"iniciativa":3,"velocidad":10,"velocidad_vuelo":80,"ataque":{"nombre":"Garras","bono":5,"danio":"2d6+3","tipo":"cortante"}}');

-- Por dónde caminó cada ficha en su último turno: [{x, y}, …] sin la casilla donde quedó.
alter table participante add column huella jsonb not null default '[]';

-- La reacción de cada uno en la ronda (ataque de oportunidad, acción preparada): se recupera al empezar su turno.
alter table participante add column reaccion boolean not null default false;

-- Lo que hace falta para agarrar, empujar y esconderse (SRD 5.1): modificadores de Fuerza, Destreza y
-- Sabiduría, el bono de Percepción (la pasiva es 10 más eso) y el tamaño.
update monstruo m set datos = m.datos || v.stats::jsonb
from (values
  ('kobold', '{"fue":-2,"des":2,"sab":-2,"percepcion":-2,"tamanio":"pequeno"}'),
  ('bandido', '{"fue":0,"des":1,"sab":0,"percepcion":0,"tamanio":"mediano"}'),
  ('cultista', '{"fue":0,"des":1,"sab":0,"percepcion":0,"tamanio":"mediano"}'),
  ('guardia', '{"fue":1,"des":1,"sab":0,"percepcion":2,"tamanio":"mediano"}'),
  ('rata-gigante', '{"fue":-2,"des":2,"sab":0,"percepcion":0,"tamanio":"pequeno"}'),
  ('goblin', '{"fue":-1,"des":2,"sab":-1,"percepcion":-1,"tamanio":"pequeno"}'),
  ('lobo', '{"fue":1,"des":2,"sab":1,"percepcion":3,"tamanio":"mediano"}'),
  ('jabali', '{"fue":1,"des":0,"sab":-1,"percepcion":-1,"tamanio":"mediano"}'),
  ('esqueleto', '{"fue":0,"des":2,"sab":-1,"percepcion":-1,"tamanio":"mediano"}'),
  ('zombi', '{"fue":1,"des":-2,"sab":-2,"percepcion":-2,"tamanio":"mediano"}'),
  ('caballo-de-monta', '{"fue":3,"des":0,"sab":0,"percepcion":0,"tamanio":"grande"}'),
  ('pantera', '{"fue":2,"des":2,"sab":2,"percepcion":4,"tamanio":"mediano"}'),
  ('serpiente-constrictora', '{"fue":2,"des":2,"sab":0,"percepcion":0,"tamanio":"grande"}'),
  ('orco', '{"fue":3,"des":1,"sab":0,"percepcion":0,"tamanio":"mediano"}'),
  ('hobgoblin', '{"fue":1,"des":1,"sab":0,"percepcion":0,"tamanio":"mediano"}'),
  ('gnoll', '{"fue":2,"des":1,"sab":0,"percepcion":0,"tamanio":"mediano"}'),
  ('maton', '{"fue":2,"des":0,"sab":0,"percepcion":0,"tamanio":"mediano"}'),
  ('oso-negro', '{"fue":2,"des":0,"sab":1,"percepcion":3,"tamanio":"mediano"}'),
  ('cocodrilo', '{"fue":2,"des":0,"sab":0,"percepcion":0,"tamanio":"grande"}'),
  ('osgo', '{"fue":2,"des":2,"sab":0,"percepcion":0,"tamanio":"mediano"}'),
  ('arania-gigante', '{"fue":2,"des":3,"sab":0,"percepcion":0,"tamanio":"grande"}'),
  ('necrofago', '{"fue":1,"des":2,"sab":0,"percepcion":0,"tamanio":"mediano"}'),
  ('lobo-terrible', '{"fue":3,"des":2,"sab":1,"percepcion":3,"tamanio":"grande"}'),
  ('oso-pardo', '{"fue":4,"des":0,"sab":1,"percepcion":3,"tamanio":"grande"}'),
  ('tigre', '{"fue":3,"des":2,"sab":1,"percepcion":3,"tamanio":"grande"}'),
  ('aguila-gigante', '{"fue":3,"des":3,"sab":2,"percepcion":4,"tamanio":"grande"}'),
  ('ogro', '{"fue":4,"des":-1,"sab":-2,"percepcion":-2,"tamanio":"grande"}')
) as v(slug, stats)
where m.slug = v.slug;

-- Agotamiento por niveles (0 a 6). Desde el 4 los PV máximos quedan a la mitad: pv_tope es el máximo que vale.
alter table personaje add column agotamiento int not null default 0 check (agotamiento between 0 and 6);
alter table personaje add column pv_tope int generated always as
  (case when agotamiento >= 4 then greatest(1, pv_max / 2) else pv_max end) stored;

-- Resistencias, inmunidades y vulnerabilidades al daño, e inmunidades a condiciones (SRD 5.1).
update monstruo m set datos = m.datos || v.defensas::jsonb
from (values
  ('esqueleto', '{"vulnerabilidades": ["contundente"], "inmunidades": ["veneno"], "inmune_condiciones": ["envenenado", "agotamiento"]}'),
  ('zombi', '{"inmunidades": ["veneno"], "inmune_condiciones": ["envenenado"]}'),
  ('necrofago', '{"inmunidades": ["veneno"], "inmune_condiciones": ["hechizado", "envenenado", "agotamiento"]}')
) as v(slug, defensas)
where m.slug = v.slug;

-- Luz: la del lugar del combate y lo que lleva encendido cada monstruo (la de los personajes va en sus efectos).
alter table combate add column luz text not null default 'brillante' check (luz in ('brillante', 'tenue', 'oscuridad'));
alter table participante add column luz text check (luz in ('vela', 'antorcha', 'linterna', 'luz'));

-- Visión en la oscuridad de los monstruos del SRD 5.1, en pies.
update monstruo set datos = datos || '{"vision_oscuridad": 60}'::jsonb
where slug in ('goblin', 'kobold', 'orco', 'hobgoblin', 'gnoll', 'osgo', 'esqueleto', 'zombi', 'necrofago', 'ogro',
  'rata-gigante', 'tigre', 'arania-gigante');

-- Comida: los días que lleva sin comer cada personaje y el día de la campaña (avanza al viajar y al descansar).
alter table personaje add column sin_comer int not null default 0 check (sin_comer >= 0);
alter table campania add column dia int not null default 1 check (dia >= 1);
