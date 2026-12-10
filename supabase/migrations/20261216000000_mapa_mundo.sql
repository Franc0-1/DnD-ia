-- Mapa del mundo: los lugares (tabla ubicacion, de la fase 2) con su casilla y tipo, los caminos entre ellos
-- y dónde está el grupo. Solo los lee el servidor: a cada jugador le llega lo que su grupo conoce.
alter table ubicacion
  add column tipo text not null default 'pueblo',
  add column x int not null default 0,
  add column y int not null default 0;
create unique index ubicacion_nombre_idx on ubicacion (campania_id, lower(nombre));

create table camino (
  campania_id uuid not null references campania(id) on delete cascade,
  desde       uuid not null references ubicacion(id) on delete cascade,
  hasta       uuid not null references ubicacion(id) on delete cascade,
  primary key (desde, hasta)
);
create index camino_campania_idx on camino(campania_id);
alter table camino enable row level security;

alter table campania add column ubicacion_id uuid references ubicacion(id) on delete set null;
