-- Fase 3.2: cada combate tiene su mapa (paredes, roca o árboles) y lo que el grupo ya exploró.
-- Sin mapa (combates empezados antes), el combate usa el llano de 12×8 sin paredes.
alter table combate
  add column mapa jsonb,
  add column explorado text check (explorado ~ '^[01]*$');
