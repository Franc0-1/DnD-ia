-- Tiempo libre: lo que cada personaje está fabricando o aprendiendo, con lo que lleva hecho (sigue entre aventuras).
-- [{"tipo": "artesania", "que": "Cota de malla", "objeto": "armadura", "total": 7500, "hecho": 2500}] en piezas de
-- cobre; [{"tipo": "idioma" | "herramienta", "que": "Enano", "total": 250, "hecho": 30}] en días.
alter table personaje add column if not exists proyectos jsonb not null default '[]';
