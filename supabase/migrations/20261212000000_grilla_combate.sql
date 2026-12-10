-- Fase 3.1: grilla de combate. pos_x y pos_y ya existían; falta cuánto movimiento gastó cada uno en su turno.
alter table participante add column movido int not null default 0 check (movido >= 0);

-- Velocidad en pies de los monstruos del catálogo que no caminan 30 (SRD 5.1). Sin el dato, el combate usa 30.
update monstruo set datos = datos || '{"velocidad": 40}' where slug in ('lobo', 'jabali', 'ogro');
update monstruo set datos = datos || '{"velocidad": 20}' where slug = 'zombi';
