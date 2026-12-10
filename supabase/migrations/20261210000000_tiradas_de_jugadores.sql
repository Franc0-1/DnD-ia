-- Tiradas que el DM le pide a un jugador: quedan pendientes hasta que el jugador toca "Tirar" en su panel.
-- El dado lo tira el servidor en ese momento; el resultado queda como evento "tiro" y lo ve toda la mesa.
create table tirada (
  id           uuid primary key default gen_random_uuid(),
  campania_id  uuid not null references campania(id) on delete cascade,
  personaje_id uuid not null references personaje(id) on delete cascade,
  tipo         text not null check (tipo in ('prueba','ataque','danio')),
  datos        jsonb not null,
  estado       text not null default 'pendiente' check (estado in ('pendiente','hecha','cancelada')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index tirada_una_pendiente_idx on tirada(personaje_id) where estado = 'pendiente';
create index tirada_pendientes_idx on tirada(campania_id) where estado = 'pendiente';
alter table tirada enable row level security;   -- sin policy: la lee el servidor (la CD no se muestra antes de tirar)
