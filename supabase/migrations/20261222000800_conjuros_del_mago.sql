-- El mago: `conjuros` es su libro y acá van los que preparó hoy. null: todavía no eligió, así que los tiene todos.
alter table personaje add column if not exists preparados text[];
