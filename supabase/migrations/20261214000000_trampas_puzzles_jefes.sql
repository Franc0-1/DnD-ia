-- Fase 3.3: trampas y acertijos (los jefes con fases usan columnas que ya existían).

-- Una salvación que pide una trampa: el jugador la tira y el servidor aplica el daño (la mitad si la pasa).
alter table tirada drop constraint tirada_tipo_check;
alter table tirada add constraint tirada_tipo_check check (tipo in ('prueba','ataque','danio','salvacion'));

-- Las trampas que puso el DM. Sin policy: los jugadores no ven las que siguen ocultas.
create table trampa (
  id           uuid primary key default gen_random_uuid(),
  campania_id  uuid not null references campania(id) on delete cascade,
  nombre       text not null,
  -- salvacion, cd, danio, tipo: los decide el servidor según el peligro y el nivel del grupo.
  datos        jsonb not null,
  estado       text not null default 'oculta'
               check (estado in ('oculta','descubierta','desarmada','disparada')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index trampa_campania_idx on trampa(campania_id) where estado in ('oculta','descubierta');
alter table trampa enable row level security;

-- Acertijos: los jugadores ven el enunciado y las pistas que ya dio el DM; la solución, nunca.
create table acertijo (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  titulo        text not null,
  enunciado     text not null,
  solucion      text not null,
  pistas        text[] not null default '{}',
  pistas_dadas  int not null default 0 check (pistas_dadas >= 0),
  estado        text not null default 'abierto' check (estado in ('abierto','resuelto','abandonado')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index acertijo_uno_abierto_idx on acertijo(campania_id) where estado = 'abierto';
alter table acertijo enable row level security;

-- Jefes: participante ya tiene es_jefe y fase desde la migración inicial.
