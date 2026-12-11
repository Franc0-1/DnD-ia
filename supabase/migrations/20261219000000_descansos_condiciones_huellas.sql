-- Condiciones de los personajes (envenenado, derribado…): las de los enemigos ya van en participante.
alter table personaje add column condiciones text[] not null default '{}';

-- En el descanso corto cada jugador tira su dado de golpe desde su panel.
alter table tirada drop constraint tirada_tipo_check;
alter table tirada add constraint tirada_tipo_check
  check (tipo in ('prueba','ataque','danio','salvacion','dado_golpe'));

-- Por dónde caminó cada ficha en su último turno: [{x, y}, …] sin la casilla donde quedó.
alter table participante add column huella jsonb not null default '[]';
