-- Quien creó la sala puede cerrarla a gente nueva: los que ya son miembros siguen entrando.
alter table campania add column cerrada boolean not null default false;
