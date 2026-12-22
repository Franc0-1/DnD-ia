-- Un dado que el jugador tira por las suyas: el DM lo lee la próxima vez que narra, pero no lo despierta.
alter table mensaje add column if not exists suelto boolean not null default false;
