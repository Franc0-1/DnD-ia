-- Volver a entrar desde otro navegador: cada jugador puede tener un código secreto y varios navegadores.

-- El código no se guarda, solo su huella (sha256). Aparte de perfil, que lo puede leer cualquiera.
create table if not exists recuperacion (
  perfil_id     uuid primary key references perfil(id) on delete cascade,
  huella        text not null unique,
  created_at    timestamptz not null default now()
);

-- Un navegador (usuario de Supabase) que entró a la cuenta de otro. Sin fila, su cuenta es la propia.
create table if not exists acceso (
  usuario_id    uuid primary key,
  perfil_id     uuid not null references perfil(id) on delete cascade,
  created_at    timestamptz not null default now()
);
create index if not exists acceso_perfil_idx on acceso(perfil_id);

-- Sin policies: solo las usa el servidor.
alter table recuperacion enable row level security;
alter table acceso       enable row level security;

create or replace function mi_perfil() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce((select perfil_id from acceso where usuario_id = auth.uid()), auth.uid())
$$;

create or replace function es_miembro(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from miembro where campania_id = c and perfil_id = mi_perfil())
$$;

drop policy if exists mensaje_ver on mensaje;
create policy mensaje_ver on mensaje for select using (
  es_miembro(campania_id) and (
    destinatario_id is null
    or exists (select 1 from personaje p where p.id = destinatario_id and p.perfil_id = mi_perfil())
  ));
