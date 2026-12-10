-- Qué hace cada jefe al pasar a su segunda fase: furia, refuerzos (con monstruoId y cantidad) o aguante.
-- null: furia (los jefes de antes).
alter table participante add column fase2 jsonb;
