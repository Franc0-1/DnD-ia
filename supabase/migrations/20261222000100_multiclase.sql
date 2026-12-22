-- Multiclase: `clase` y `subclase` son las de la clase con la que empezó y `nivel` es el total. Las que sumó van acá,
-- con su nivel: [{"clase": "mago", "subclase": null, "nivel": 2, "dados_usados": 1}]. El nivel de la primera es el resto.
alter table personaje add column if not exists otras_clases jsonb not null default '[]';
