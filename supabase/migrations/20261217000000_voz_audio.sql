-- La voz del DM hecha por Azure: el audio de cada narración se arma una vez y lo escuchan todas las pantallas.
-- audio null = se está armando (la primera pantalla que lo pidió lo arma; las demás esperan).
create table voz_audio (
  mensaje_id uuid primary key references mensaje(id) on delete cascade,
  campania_id uuid not null references campania(id) on delete cascade,
  audio bytea,
  created_at timestamptz not null default now()
);
create index voz_audio_campania_idx on voz_audio (campania_id, created_at desc);
-- Sin policies: solo el servidor (que chequea quién puede escuchar cada mensaje) lo lee y lo escribe.
alter table voz_audio enable row level security;
