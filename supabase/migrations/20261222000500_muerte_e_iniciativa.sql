-- La salvación de muerte y la iniciativa las tira cada jugador con su botón.
alter table tirada drop constraint tirada_tipo_check;
alter table tirada add constraint tirada_tipo_check
  check (tipo in ('prueba','ataque','danio','salvacion','dado_golpe','concentracion','dado','concurso',
    'muerte','iniciativa'));

-- null: ese personaje todavía no la tiró. El combate empieza cuando la tienen todos.
alter table participante alter column iniciativa drop not null;
