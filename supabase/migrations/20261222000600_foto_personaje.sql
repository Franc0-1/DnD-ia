-- La foto del personaje: la sube su jugador (ya achicada por el navegador) y la ve toda la sala.
create table if not exists retrato (
  id uuid primary key default gen_random_uuid(),
  personaje_id uuid not null unique references personaje(id) on delete cascade,
  imagen bytea not null check (octet_length(imagen) <= 300000),
  created_at timestamptz not null default now()
);
-- Sin policies: solo el servidor (que chequea quién es de la sala) la lee y la escribe.
alter table retrato enable row level security;
-- El id de su retrato, a mano en cada consulta del personaje. Cambia con cada foto: así la dirección también.
alter table personaje add column if not exists foto uuid;
