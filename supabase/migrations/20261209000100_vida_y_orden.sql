-- Lo que el motor de reglas necesita guardar entre turnos (revisión del motor, 2026-12-09).

-- Salvaciones de muerte: duran varios turnos, así que tienen que sobrevivir a la recarga desde la base.
alter table personaje
  add column exitos_muerte smallint not null default 0 check (exitos_muerte between 0 and 3),
  add column fallos_muerte smallint not null default 0 check (fallos_muerte between 0 and 3),
  -- El estado sale de los PV (igual que validarVida en el motor).
  add constraint personaje_estado_pv_check check ((estado = 'consciente') = (pv_actual > 0));

-- Los PV de un personaje viven solo en `personaje`; en combate no se duplican.
-- `participante` guarda PV solo de monstruos y PNJ.
alter table participante
  alter column pv_actual drop not null,
  alter column pv_max drop not null,
  add column pv_temp int not null default 0 check (pv_temp >= 0),
  add constraint participante_pv_check check (
    case when personaje_id is not null
      then pv_actual is null and pv_max is null
      else pv_actual is not null and pv_max is not null and pv_actual <= pv_max
    end
  );

-- El orden de turnos con los desempates ya resueltos. `iniciativa` sola no alcanza: los empates
-- volverían en cualquier orden al recargar y `turno_idx` apuntaría a otro.
alter table combate
  add column orden uuid[] not null default '{}',
  add constraint combate_turno_check check (cardinality(orden) = 0 or turno_idx < cardinality(orden));

-- Dados de golpe gastados (se recuperan con el descanso largo). El total es el nivel.
alter table personaje
  add column dados_golpe_usados smallint not null default 0,
  add constraint personaje_dados_golpe_check check (dados_golpe_usados between 0 and nivel);

-- Formato de `competencias`: las que usa el motor de reglas llevan prefijo, el resto es texto libre.
comment on column personaje.competencias is
  'salvacion:<atributo>, habilidad:<habilidad>, pericia:<habilidad> (ids de modulos/reglas); armas, armaduras y herramientas como texto libre';
