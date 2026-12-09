-- dnd-ia — esquema inicial (PostgreSQL / Supabase). Las migraciones ya aplicadas no se editan: se agrega una nueva.
-- Convenciones: PK uuid, timestamps TIMESTAMPTZ, estados como text + CHECK (no enums),
-- índice en cada FK, columna version donde hay escrituras concurrentes.
-- Los clientes solo LEEN (RLS). Todas las escrituras pasan por el servidor (conexión directa a Postgres).


create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ───────────── Núcleo: usuarios y campañas (fase 1) ─────────────

create table perfil (
  id            uuid primary key,                      -- = auth.users.id
  nombre        text not null check (length(nombre) between 1 and 40),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table campania (
  id            uuid primary key default gen_random_uuid(),
  duenio_id     uuid not null references perfil(id),
  nombre        text not null,
  codigo_sala   text not null unique check (codigo_sala ~ '^[A-Z0-9]{6}$'),
  semilla       bigint not null,
  modo_muerte   text not null default 'suave' check (modo_muerte in ('suave','reglas')),
  estado        text not null default 'activa' check (estado in ('activa','pausada','terminada')),
  modelo_dm     text not null default 'claude-haiku-5-5',
  version       int not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index campania_duenio_idx on campania(duenio_id);
create index campania_activa_idx on campania(estado) where deleted_at is null;

-- Spoilers: la biblia del mundo y los ingredientes aleatorios. Sin policy de lectura para clientes.
create table campania_secreto (
  campania_id   uuid primary key references campania(id) on delete cascade,
  ingredientes  jsonb not null,                        -- resultado de las tablas aleatorias
  biblia        jsonb not null,                        -- villano, secretos, actos, encuentros, secretos de PNJ
  updated_at    timestamptz not null default now()
);

create table miembro (
  campania_id   uuid not null references campania(id) on delete cascade,
  perfil_id     uuid not null references perfil(id) on delete cascade,
  rol           text not null default 'jugador' check (rol in ('duenio','jugador')),
  created_at    timestamptz not null default now(),
  primary key (campania_id, perfil_id)
);
create index miembro_perfil_idx on miembro(perfil_id);

-- ───────────── Personajes (fase 1) ─────────────

create table personaje (
  id              uuid primary key default gen_random_uuid(),
  campania_id     uuid not null references campania(id) on delete cascade,
  perfil_id       uuid not null references perfil(id),
  nombre          text not null,
  raza            text not null,
  clase           text not null,
  subclase        text,
  nivel           int not null default 1 check (nivel between 1 and 20),
  xp              int not null default 0 check (xp >= 0),
  trasfondo       text,
  alineamiento    text,
  fue             int not null check (fue between 1 and 30),
  des             int not null check (des between 1 and 30),
  con             int not null check (con between 1 and 30),
  intel           int not null check (intel between 1 and 30),
  sab             int not null check (sab between 1 and 30),
  car             int not null check (car between 1 and 30),
  pv_max          int not null check (pv_max > 0),
  pv_actual       int not null check (pv_actual >= 0),
  pv_temp         int not null default 0 check (pv_temp >= 0),
  ca              int not null check (ca between 1 and 40),
  velocidad       int not null default 30,
  competencias    text[] not null default '{}',        -- salvaciones, habilidades, armas, armaduras
  idiomas         text[] not null default '{}',
  rasgos          jsonb not null default '[]',         -- rasgos fuera del SRD quedan como texto
  espacios_conjuro jsonb not null default '{}',        -- {"1": {"max": 2, "usados": 0}, ...}
  mo_cobre        int not null default 0 check (mo_cobre >= 0),
  mo_plata        int not null default 0 check (mo_plata >= 0),
  mo_electro      int not null default 0 check (mo_electro >= 0),
  mo_oro          int not null default 0 check (mo_oro >= 0),
  mo_platino      int not null default 0 check (mo_platino >= 0),
  historia        text,
  inspiracion     boolean not null default false,
  estado          text not null default 'consciente' check (estado in ('consciente','inconsciente','muerto')),
  origen          text not null check (origen in ('ia','pdf','manual')),
  version         int not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index personaje_vivo_uq on personaje(campania_id, perfil_id) where estado <> 'muerto';
create index personaje_campania_idx on personaje(campania_id);
create index personaje_perfil_idx on personaje(perfil_id);

-- ───────────── Catálogo SRD (fase 1; datos de seed) ─────────────

create table objeto (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid references campania(id) on delete cascade,  -- null = SRD global; no null = generado en la campaña
  slug          text not null,
  nombre        text not null,
  tipo          text not null check (tipo in ('arma','armadura','equipo','consumible','magico','tesoro')),
  rareza        text check (rareza in ('comun','poco_comun','raro','muy_raro','legendario')),
  precio_pc     int check (precio_pc >= 0),            -- en piezas de cobre para evitar decimales
  datos         jsonb not null default '{}',
  created_at    timestamptz not null default now()
);
create unique index objeto_slug_uq on objeto(coalesce(campania_id, '00000000-0000-0000-0000-000000000000'::uuid), slug);
create index objeto_campania_idx on objeto(campania_id);

create table conjuro (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,
  nombre        text not null,
  nivel         int not null check (nivel between 0 and 9),
  escuela       text not null,
  datos         jsonb not null
);

create table monstruo (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,
  nombre        text not null,
  vd            numeric(4,3) not null check (vd >= 0),  -- valor de desafío (0.125, 0.25, ...)
  tipo          text not null,
  datos         jsonb not null                          -- bloque de estadísticas completo
);
create index monstruo_vd_idx on monstruo(vd);

create table inventario (
  personaje_id  uuid not null references personaje(id) on delete cascade,
  objeto_id     uuid not null references objeto(id),
  cantidad      int not null default 1 check (cantidad > 0),
  equipado      boolean not null default false,
  primary key (personaje_id, objeto_id)
);
create index inventario_objeto_idx on inventario(objeto_id);

create table conjuro_conocido (
  personaje_id  uuid not null references personaje(id) on delete cascade,
  conjuro_id    uuid not null references conjuro(id),
  preparado     boolean not null default false,
  primary key (personaje_id, conjuro_id)
);
create index conjuro_conocido_conjuro_idx on conjuro_conocido(conjuro_id);

-- ───────────── Partida: sesiones, escenas, mensajes, eventos, memoria (fase 1) ─────────────

create table sesion (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  numero        int not null check (numero > 0),
  iniciada_en   timestamptz not null default now(),
  terminada_en  timestamptz,
  resumen       text,                                  -- "Anteriormente en..."
  unique (campania_id, numero)
);

create table escena (
  id            uuid primary key default gen_random_uuid(),
  sesion_id     uuid not null references sesion(id) on delete cascade,
  ubicacion_id  uuid,                                  -- FK agregada en fase 2
  orden         int not null,
  titulo        text not null,
  resumen       text,                                  -- crónica y memoria
  created_at    timestamptz not null default now(),
  unique (sesion_id, orden)
);
create index escena_ubicacion_idx on escena(ubicacion_id);

-- Un turno del DM. Hace de lock (un solo turno en_curso por campaña) y guarda la
-- conversación con la IA mientras avanza, para reanudar tras una caída sin repetir efectos.
create table turno (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  estado        text not null default 'en_curso' check (estado in ('en_curso','terminado','fallido')),
  mensajes_ia   jsonb not null default '[]',           -- mensajes intercambiados con Claude en este turno
  rondas        int not null default 0 check (rondas between 0 and 8),
  error         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()      -- latido: si queda viejo (>2 min) otro proceso lo toma
);
create unique index turno_en_curso_uq on turno(campania_id) where estado = 'en_curso';
create index turno_campania_idx on turno(campania_id, created_at desc);

create table mensaje (
  id              uuid primary key default gen_random_uuid(),
  campania_id     uuid not null references campania(id) on delete cascade,
  escena_id       uuid references escena(id) on delete set null,
  turno_id        uuid references turno(id) on delete set null,       -- null = mensaje de jugador sin procesar
  autor_tipo      text not null check (autor_tipo in ('jugador','dm','sistema')),
  personaje_id    uuid references personaje(id) on delete set null,   -- autor si es jugador
  destinatario_id uuid references personaje(id) on delete cascade,    -- no null = mensaje secreto
  contenido       text not null check (length(contenido) <= 8000),
  created_at      timestamptz not null default now()
);
create index mensaje_campania_fecha_idx on mensaje(campania_id, created_at desc);
create index mensaje_escena_idx on mensaje(escena_id);
create index mensaje_sin_procesar_idx on mensaje(campania_id, created_at) where turno_id is null and autor_tipo = 'jugador';
create index mensaje_personaje_idx on mensaje(personaje_id);
create index mensaje_destinatario_idx on mensaje(destinatario_id);

-- Log append-only de todo lo que cambia el estado: tiradas, daño, objetos, reputación...
-- tool_use_id hace idempotente cada herramienta del DM (un reintento no aplica daño dos veces).
create table evento (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  tipo          text not null,
  actor         text not null,                         -- 'dm', 'sistema' o id de personaje
  tool_use_id   text,
  datos         jsonb not null,
  created_at    timestamptz not null default now(),
  unique (campania_id, tool_use_id)
);
create index evento_campania_fecha_idx on evento(campania_id, created_at desc);

create table hecho (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  texto         text not null,
  importancia   int not null default 1 check (importancia between 1 and 3),
  created_at    timestamptz not null default now()
);
create index hecho_campania_idx on hecho(campania_id, importancia desc);

-- ───────────── Combate (fase 1) y mapa (fase 3) ─────────────

create table mapa (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  ubicacion_id  uuid,                                  -- FK agregada en fase 2
  semilla       bigint not null,
  ancho         int not null check (ancho between 5 and 100),
  alto          int not null check (alto between 5 and 100),
  celdas        jsonb not null,
  niebla        jsonb not null default '[]',           -- celdas reveladas
  created_at    timestamptz not null default now()
);
create index mapa_campania_idx on mapa(campania_id);
create index mapa_ubicacion_idx on mapa(ubicacion_id);

create table combate (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  escena_id     uuid references escena(id) on delete set null,
  mapa_id       uuid references mapa(id) on delete set null,
  estado        text not null default 'activo' check (estado in ('activo','terminado')),
  ronda         int not null default 1 check (ronda > 0),
  turno_idx     int not null default 0 check (turno_idx >= 0),
  version       int not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index combate_campania_idx on combate(campania_id);
create index combate_escena_idx on combate(escena_id);
create index combate_mapa_idx on combate(mapa_id);
create unique index combate_un_activo_uq on combate(campania_id) where estado = 'activo';

create table participante (
  id            uuid primary key default gen_random_uuid(),
  combate_id    uuid not null references combate(id) on delete cascade,
  personaje_id  uuid references personaje(id) on delete cascade,
  monstruo_id   uuid references monstruo(id),
  pnj_id        uuid,                                  -- FK agregada en fase 2
  nombre        text not null,
  iniciativa    int not null,
  pv_actual     int not null check (pv_actual >= 0),
  pv_max        int not null check (pv_max > 0),
  ca            int not null,
  pos_x         int,
  pos_y         int,
  condiciones   text[] not null default '{}',
  es_jefe       boolean not null default false,
  fase          int not null default 1,
  updated_at    timestamptz not null default now(),
  version       int not null default 1,
  check (num_nonnulls(personaje_id, monstruo_id, pnj_id) = 1)
);
create index participante_combate_idx on participante(combate_id, iniciativa desc);
create index participante_personaje_idx on participante(personaje_id);
create index participante_monstruo_idx on participante(monstruo_id);
create index participante_pnj_idx on participante(pnj_id);

-- ───────────── Mundo vivo (fase 2) ─────────────

create table ubicacion (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  padre_id      uuid references ubicacion(id) on delete set null,
  nombre        text not null,
  bioma         text not null,
  descripcion   text,
  visitada      boolean not null default false,
  imagen_url    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index ubicacion_campania_idx on ubicacion(campania_id);
create index ubicacion_padre_idx on ubicacion(padre_id);

create table faccion (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  nombre        text not null,
  descripcion   text,
  objetivo      text,
  reputacion    int not null default 0 check (reputacion between -100 and 100),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (campania_id, nombre)
);

create table pnj (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  faccion_id    uuid references faccion(id) on delete set null,
  ubicacion_id  uuid references ubicacion(id) on delete set null,
  nombre        text not null,
  descripcion   text,
  actitud       text not null default 'neutral' check (actitud in ('hostil','desconfiado','neutral','amistoso','aliado')),
  voz_id        text,                                  -- voz del navegador
  voz_tono      real not null default 1.0,
  voz_velocidad real not null default 1.0,
  vivo          boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index pnj_campania_idx on pnj(campania_id);
create index pnj_faccion_idx on pnj(faccion_id);
create index pnj_ubicacion_idx on pnj(ubicacion_id);

create table mercancia (
  pnj_id        uuid not null references pnj(id) on delete cascade,
  objeto_id     uuid not null references objeto(id),
  precio_pc     int not null check (precio_pc >= 0),
  stock         int not null default 1 check (stock >= 0),
  primary key (pnj_id, objeto_id)
);
create index mercancia_objeto_idx on mercancia(objeto_id);

create table mision (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  personaje_id  uuid references personaje(id) on delete set null,   -- no null = misión personal
  titulo        text not null,
  descripcion   text,
  tipo          text not null check (tipo in ('principal','secundaria','personal')),
  estado        text not null default 'activa' check (estado in ('activa','completada','fallida')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index mision_campania_idx on mision(campania_id, estado);
create index mision_personaje_idx on mision(personaje_id);

create table votacion (
  id            uuid primary key default gen_random_uuid(),
  campania_id   uuid not null references campania(id) on delete cascade,
  pregunta      text not null,
  opciones      text[] not null check (cardinality(opciones) between 2 and 6),
  estado        text not null default 'abierta' check (estado in ('abierta','cerrada')),
  cierra_en     timestamptz,
  created_at    timestamptz not null default now()
);
create index votacion_campania_idx on votacion(campania_id);

create table voto (
  votacion_id   uuid not null references votacion(id) on delete cascade,
  personaje_id  uuid not null references personaje(id) on delete cascade,
  opcion        int not null check (opcion >= 0),
  primary key (votacion_id, personaje_id)
);
create index voto_personaje_idx on voto(personaje_id);

-- FKs diferidas a fase 2
alter table escena       add constraint escena_ubicacion_fk       foreign key (ubicacion_id) references ubicacion(id) on delete set null;
alter table mapa         add constraint mapa_ubicacion_fk         foreign key (ubicacion_id) references ubicacion(id) on delete set null;
alter table participante add constraint participante_pnj_fk       foreign key (pnj_id)       references pnj(id)       on delete cascade;

-- ───────────── Triggers updated_at ─────────────
create trigger perfil_updated     before update on perfil           for each row execute function set_updated_at();
create trigger campania_updated   before update on campania         for each row execute function set_updated_at();
create trigger secreto_updated    before update on campania_secreto for each row execute function set_updated_at();
create trigger personaje_updated  before update on personaje        for each row execute function set_updated_at();
create trigger turno_updated      before update on turno            for each row execute function set_updated_at();
create trigger combate_updated    before update on combate          for each row execute function set_updated_at();
create trigger mision_updated     before update on mision           for each row execute function set_updated_at();
create trigger faccion_updated    before update on faccion          for each row execute function set_updated_at();
create trigger pnj_updated        before update on pnj              for each row execute function set_updated_at();
create trigger ubicacion_updated  before update on ubicacion        for each row execute function set_updated_at();
create trigger participante_updated before update on participante   for each row execute function set_updated_at();

-- ───────────── RLS: los jugadores leen solo sus campañas; nadie escribe desde el cliente ─────────────

create or replace function es_miembro(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from miembro where campania_id = c and perfil_id = auth.uid())
$$;

alter table perfil           enable row level security;
alter table campania         enable row level security;
alter table campania_secreto enable row level security;   -- sin policy: invisible para clientes
alter table miembro          enable row level security;
alter table personaje        enable row level security;
alter table objeto           enable row level security;
alter table conjuro          enable row level security;
alter table monstruo         enable row level security;
alter table inventario       enable row level security;
alter table conjuro_conocido enable row level security;
alter table sesion           enable row level security;
alter table escena           enable row level security;
alter table turno            enable row level security;   -- sin policy: conversación interna con la IA
alter table mensaje          enable row level security;
alter table evento           enable row level security;
alter table hecho            enable row level security;   -- sin policy: memoria interna del DM
alter table mapa             enable row level security;
alter table combate          enable row level security;
alter table participante     enable row level security;
alter table ubicacion        enable row level security;
alter table faccion          enable row level security;
alter table pnj              enable row level security;
alter table mercancia        enable row level security;
alter table mision           enable row level security;
alter table votacion         enable row level security;
alter table voto             enable row level security;

create policy perfil_ver      on perfil    for select using (true);
create policy campania_ver    on campania  for select using (es_miembro(id) and deleted_at is null);
create policy miembro_ver     on miembro   for select using (es_miembro(campania_id));
create policy personaje_ver   on personaje for select using (es_miembro(campania_id));
create policy objeto_ver      on objeto    for select using (campania_id is null or es_miembro(campania_id));
create policy conjuro_ver     on conjuro   for select using (true);
create policy monstruo_ver    on monstruo  for select using (true);
create policy inventario_ver  on inventario for select using (exists (select 1 from personaje p where p.id = personaje_id and es_miembro(p.campania_id)));
create policy conocido_ver    on conjuro_conocido for select using (exists (select 1 from personaje p where p.id = personaje_id and es_miembro(p.campania_id)));
create policy sesion_ver      on sesion    for select using (es_miembro(campania_id));
create policy escena_ver      on escena    for select using (exists (select 1 from sesion s where s.id = sesion_id and es_miembro(s.campania_id)));
create policy mensaje_ver     on mensaje   for select using (
  es_miembro(campania_id) and (
    destinatario_id is null
    or exists (select 1 from personaje p where p.id = destinatario_id and p.perfil_id = auth.uid())
  ));
create policy evento_ver      on evento    for select using (es_miembro(campania_id));
create policy mapa_ver        on mapa      for select using (es_miembro(campania_id));
create policy combate_ver     on combate   for select using (es_miembro(campania_id));
create policy participante_ver on participante for select using (exists (select 1 from combate c where c.id = combate_id and es_miembro(c.campania_id)));
create policy ubicacion_ver   on ubicacion for select using (es_miembro(campania_id) and visitada);
create policy faccion_ver     on faccion   for select using (es_miembro(campania_id));
create policy pnj_ver         on pnj       for select using (es_miembro(campania_id));
create policy mercancia_ver   on mercancia for select using (exists (select 1 from pnj n where n.id = pnj_id and es_miembro(n.campania_id)));
create policy mision_ver      on mision    for select using (es_miembro(campania_id));
create policy votacion_ver    on votacion  for select using (es_miembro(campania_id));
create policy voto_ver        on voto      for select using (exists (select 1 from votacion v where v.id = votacion_id and es_miembro(v.campania_id)));
