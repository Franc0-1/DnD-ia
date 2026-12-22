-- La armadura y el escudo que lleva puestos, como figuran en lo que lleva: {"armadura": "Cota de malla", "escudo": null}.
-- null: todavía no se sabe (personajes de antes); se deduce de su CA la primera vez que hace falta.
alter table personaje add column if not exists puesto jsonb;

-- Lo que no es del manual y quien creó la sala decidió dejar en la ficha ("ataque:Rayo láser").
alter table personaje add column if not exists revisado text[] not null default '{}';

-- La pelea es bajo el agua: cambian los ataques, el movimiento y el fuego.
alter table combate add column if not exists agua boolean not null default false;
