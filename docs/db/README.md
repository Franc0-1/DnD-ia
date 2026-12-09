# Base de datos

- [supabase/migrations/](../../supabase/migrations/): el esquema PostgreSQL (Supabase) como migraciones. Lo testea [supabase/esquema.test.ts](../../supabase/esquema.test.ts) en PGlite (Postgres en memoria): constraints y RLS.
- [der/](der/): DER en notación Chen. Se genera desde un solo modelo con `node docs/db/der/generar-der.mjs` (escribe los `.dot`); los `.svg` se renderizan con Graphviz.

| Diagrama                               | Contenido                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------- |
| [der-general.svg](der/der-general.svg) | Todas las entidades y relaciones, solo claves                                 |
| [der-nucleo.svg](der/der-nucleo.svg)   | Perfil, Campaña, Personaje, Objeto, Conjuro (todos los atributos)             |
| [der-partida.svg](der/der-partida.svg) | Sesión, Escena, Mensaje, Evento, Hecho, Combate, Participante, Mapa, Monstruo |
| [der-mundo.svg](der/der-mundo.svg)     | Ubicación, Facción, PNJ, Misión, Votación                                     |

En las vistas de detalle, los rectángulos grises son entidades de otro diagrama que se muestran solo para ver la conexión.

## Notación Chen usada

| Símbolo                | Significado                                  |
| ---------------------- | -------------------------------------------- |
| Rectángulo             | Entidad                                      |
| Doble rectángulo       | Entidad débil (Sesión, Escena)               |
| Rombo                  | Relación                                     |
| Doble rombo            | Relación identificadora                      |
| Óvalo                  | Atributo                                     |
| Texto subrayado        | Clave (clave parcial en entidades débiles)   |
| Doble óvalo            | Atributo multivaluado                        |
| Óvalo punteado         | Atributo derivado (se calcula, no se guarda) |
| Óvalo con óvalos hijos | Atributo compuesto                           |
| Línea doble            | Participación total                          |
| 1, N, M                | Cardinalidad                                 |

## Del modelo conceptual a las tablas

- Las relaciones N:M con atributos son tablas: `miembro` (participa en), `inventario` (posee), `conjuro_conocido` (conoce), `mercancia` (vende), `voto` (vota en).
- `ingredientes` y `biblia_mundo` de Campaña viven en `campania_secreto`, una tabla aparte **sin permiso de lectura para los jugadores**, porque tienen spoilers. Lo mismo pasa con `hecho`, que es la memoria interna del DM.
- Los atributos multivaluados (competencias, idiomas, condiciones, opciones) se guardan como `text[]`, y los compuestos se aplanan en columnas (`mo_oro`, `pv_max`, `voz_tono`, ...).
- Los derivados (modificadores, bono de competencia, percepción pasiva) no se guardan: los calcula el motor de reglas.
- Participante referencia exactamente a uno de personaje, monstruo o PNJ (constraint `num_nonnulls(...) = 1`).
- Solo puede haber un combate activo por campaña (índice único parcial).
- `evento.tool_use_id` es único por campaña, así una herramienta del DM reintentada no se aplica dos veces.
- `turno` hace de lock: el índice único parcial deja un solo turno `en_curso` por campaña. También guarda la conversación con la IA (`mensajes_ia`) para reanudar un turno cortado sin repetir efectos. Los mensajes de jugadores con `turno_id` nulo son los que todavía no procesó el DM.
- Un jugador puede tener un solo personaje vivo por campaña (índice único parcial `where estado <> 'muerto'`).
- El estado de un personaje sale de sus PV: `consciente` si y solo si `pv_actual > 0` (igual que `validarVida` en el motor). Las salvaciones de muerte (`exitos_muerte`, `fallos_muerte`) se guardan porque duran varios turnos.
- Los PV de un personaje viven solo en `personaje`. En `participante` los PV van nulos para personajes y llenos para monstruos y PNJ.
- `personaje.dados_golpe_usados` va de 0 al nivel (un dado de golpe por nivel).
- `personaje.competencias` usa prefijos para lo que calcula el motor: `salvacion:fue`, `habilidad:sigilo`, `pericia:sigilo` (los ids son los de `modulos/reglas`). Armas, armaduras y herramientas van como texto libre.
- `combate.orden` guarda el orden de turnos con los empates ya resueltos, y `turno_idx` apunta dentro de esa lista.

## Reglas de seguridad (RLS)

- Los clientes **solo leen**, y solo las campañas de las que son miembros. Todas las escrituras pasan por el servidor, que usa una conexión directa a Postgres.
- `campania_secreto`, `hecho` y `turno` no tienen permiso de lectura para nadie desde el navegador.
- Probado en PGlite como usuario sin privilegios: un miembro ve su campaña, uno que no es miembro no la ve, y nadie lee la biblia ni los turnos.
- Un mensaje secreto (`destinatario_id`) solo lo ve el jugador destinatario.
- Las ubicaciones solo se ven cuando ya fueron visitadas.

## Validador de la skill `database-schema-designer`

`schema_validator.py --strict` marca 8 "errores" de FK sin índice. Son falsos positivos: en todos los casos la FK es la primera columna de una PK compuesta o de un `unique`, que ya sirve como índice (por ejemplo, `inventario(personaje_id, objeto_id)`). Los avisos de `created_at`/`updated_at` que quedan son a propósito: las tablas de catálogo SRD y las de log append-only (`evento`, `mensaje`, `hecho`) no se actualizan.

## Cuando cambie el esquema

1. Crear una migración nueva en `supabase/migrations/`. Nunca editar una migración ya aplicada.
2. Actualizar el modelo en `der/generar-der.mjs` y regenerar los diagramas (`npm run der`), y agregar casos a `supabase/esquema.test.ts`.
3. Regenerar los tipos TypeScript (`supabase gen types`).
