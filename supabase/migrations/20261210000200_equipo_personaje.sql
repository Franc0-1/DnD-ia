-- Lo que lleva cada personaje, sus ataques y conjuros, como texto (de su hoja PDF o del equipo inicial de su clase).
-- shortcut: texto libre en vez de filas de inventario/conjuro_conocido; pasar a esas tablas cuando haya objetos del SRD cargados.
alter table personaje
  add column equipo text[] not null default '{}',
  add column ataques text[] not null default '{}',
  add column conjuros text[] not null default '{}';
