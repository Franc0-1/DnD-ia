# Arquitectura

Decisiones tomadas siguiendo los flujos de la skill `senior-architect` (selección de patrón, monolito vs. microservicios) y `database-schema-designer` (modelo de datos). El modelo de datos está en [db/README.md](db/README.md).

## ADR-001: Monolito modular

**Contexto.** Un solo desarrollador, MVP que tiene que salir rápido, un único despliegue y una base de datos compartida.

**Decisión.** Una sola app Next.js dividida en **módulos con fronteras claras**. Puertos y adaptadores (hexagonal) **solo en los bordes externos**: IA, imágenes, voz y PDF.

**Por qué no microservicios.** El checklist de la skill da monolito en las 5 casillas: equipo de menos de 10, dominio todavía cambiante, prioridad en iterar rápido, operación mínima y base compartida aceptable.

**Consecuencias.** Un deploy, una base y tests simples. Si un módulo necesitara escalar aparte (por ejemplo, el DM), se puede extraer porque ya tiene su frontera.

## Componentes

```mermaid
flowchart LR
  subgraph Navegador["Navegador (cada jugador)"]
    UI[Paneles React]
    STT[Voz a texto<br/>Web Speech API]
    TTS[Texto a voz<br/>speechSynthesis]
  end
  subgraph Servidor["Servidor Next.js"]
    API[Route handlers<br/>validación Zod]
    COLA[Turno con lease<br/>uno a la vez por campaña]
    DM[Módulo DM<br/>contexto + herramientas]
    REGLAS[Motor de reglas<br/>puro, sin IO]
    REPO[Repositorios<br/>Postgres directo, postgres.js]
  end
  subgraph Externos
    CLAUDE[(Claude API<br/>Haiku 5.5)]
    IMG[(Imágenes<br/>gratis o barato)]
    SB[(Supabase<br/>Postgres + Realtime)]
  end
  STT --> UI
  UI -- acciones --> API --> COLA --> DM
  DM <--> CLAUDE
  DM --> REGLAS
  DM --> REPO --> SB
  DM --> IMG
  SB -- realtime, solo lectura con RLS --> UI
  UI --> TTS
```

## Flujo de un turno

```mermaid
sequenceDiagram
  participant J as Jugador
  participant A as API
  participant C as Cola campaña
  participant D as DM
  participant L as Claude
  participant R as Reglas
  participant B as Supabase
  J->>A: POST /turno {texto} (Zod, rate limit)
  A->>B: guarda mensaje (turno_id = null)
  A-->>J: 202 recibido
  A->>C: after(): intenta tomar el turno (índice único: un turno en_curso)
  alt otro proceso ya tiene el turno
    C-->>A: listo, ese proceso va a leer este mensaje
  else lo toma
    C->>C: espera ~3 s y reclama los mensajes sin procesar
    C->>D: procesa el turno
  end
  D->>B: lee estado + memoria
  D->>L: system cacheado + biblia + resumen + últimos mensajes
  loop máx. 8 rondas de herramientas
    L-->>D: tool_use (ej. aplicar_daño)
    D->>D: valida input con Zod
    D->>R: calcula (dados, daño, CA...)
    D->>B: transacción: cambio de estado + evento (tool_use_id único)
    D->>B: guarda la conversación del turno + latido
    D->>L: tool_result
  end
  L-->>D: narración final
  D->>B: guarda mensaje del DM y cierra el turno
  D->>C: si llegaron mensajes nuevos, repite
  B-->>J: realtime a todos los paneles
```

## Escrituras y transacciones

- **Servidor:** escribe con una conexión directa a Postgres (`postgres.js` con SQL escrito a mano, a través del pooler de Supabase; Drizzle se suma solo si las consultas crecen tanto que convenga). Así cada herramienta del DM aplica su cambio y su evento en una **transacción real**. El cliente REST de Supabase no sirve para esto, porque cada llamada es una transacción separada y no puede mantener un lock.
- **Navegador:** `supabase-js` solo para auth, realtime y lecturas, siempre filtradas por RLS.
- **Turno con lease:** la tabla `turno` tiene un índice único parcial que permite un solo turno `en_curso` por campaña. Quien logra insertar es el que procesa. Mientras trabaja actualiza `updated_at` (latido). Si un proceso muere, después de 2 minutos sin latido otro marca ese turno como `fallido` y toma el siguiente.
- **Reanudar sin duplicar:** el turno guarda la conversación con Claude a medida que avanza (`mensajes_ia`). Si se cae a mitad, se retoma desde ahí en lugar de volver a llamar a la IA desde cero, que podría aplicar el daño de nuevo con otro `tool_use_id`.

## Módulos y reglas de dependencia

| Módulo       | Responsabilidad                                                                                                                         | Puede importar                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `reglas`     | Dados, modificadores, ataques, daño, iniciativa, encuentros, descansos. **Funciones puras**                                             | nada (solo datos SRD)                                              |
| `campania`   | Crear y unirse a una campaña, código de sala, tablas aleatorias y semilla                                                               | `reglas`, `db`                                                     |
| `personajes` | Creación guiada, importador de PDF, validación y recálculo                                                                              | `reglas`, `db`, `ia`                                               |
| `dm`         | Biblia del mundo, prompt, armado de contexto, herramientas, bucle, resúmenes                                                            | `reglas`, `campania`, `personajes`, `combate`, `mundo`, `db`, `ia` |
| `combate`    | Iniciar y terminar, turnos, participantes, fases de jefe. Por ahora vive en `dm/combate.ts`: se separa cuando lo use algo más que el DM | `reglas`, `db`                                                     |
| `mundo`      | Ubicaciones, facciones, PNJ, misiones, votaciones, tienda (fase 2)                                                                      | `reglas`, `db`                                                     |
| `mapa`       | Generación con rot.js, visión y niebla (fase 3)                                                                                         | `reglas`                                                           |
| `ia`         | Adaptador de Claude (puerto `Llm`) y adaptador falso para tests                                                                         | —                                                                  |
| `imagenes`   | Puerto `GeneradorImagen` con proveedor gratis y pago                                                                                    | —                                                                  |
| `db`         | Cliente Supabase, repositorios, tipos generados                                                                                         | —                                                                  |

Reglas que se hacen cumplir con ESLint (`no-restricted-imports`):

- Nadie importa archivos internos de otro módulo: solo su `index.ts`.
- `reglas` no importa nada con IO (ni `db`, ni `ia`, ni `fetch`).
- Nada del cliente importa código de `server-only` (claves y service role).

## Estructura de carpetas

```
src/
  app/                      rutas Next.js (UI y route handlers)
    page.tsx                inicio: crear o unirse a una sala
    sala/[codigo]/          panel de juego + panel personal
    api/                    route handlers (turno, unirse, importar-pdf, ...)
  modulos/
    reglas/  campania/  personajes/  dm/  combate/  mundo/  mapa/
    ia/  imagenes/  db/
  ui/                       componentes compartidos (dados, ficha, chat, botón Hablar)
data/srd/                   JSON SRD 5.1 (monstruos, conjuros, objetos, clases)
supabase/migrations/        migraciones versionadas
tests/e2e/                  Playwright
docs/                       este documento, plan, base de datos
```

Cada módulo tiene `index.ts` (API pública), sus archivos internos y sus tests al lado (`*.test.ts`).

## Robustez: cómo evitamos que se rompa

| Riesgo                                                                  | Mecanismo                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Un jugador hace trampa o un bug del cliente corrompe el estado          | **Servidor autoritativo.** El cliente solo lee (RLS) y todas las escrituras pasan por route handlers                                                                                                                                                                                  |
| 6 jugadores hablan a la vez y se pisan                                  | **Un turno a la vez por campaña** con la tabla `turno` (índice único parcial). Los mensajes que llegan mientras tanto quedan con `turno_id = null` y los toma el turno siguiente. La ventana de ~3 s los junta                                                                        |
| El proceso del turno muere a mitad                                      | Latido en `turno.updated_at`; sin latido por 2 minutos, el turno pasa a `fallido` y se reanuda desde `mensajes_ia`                                                                                                                                                                    |
| La IA inventa datos o manda JSON roto                                   | **Toda entrada de herramienta se valida con Zod**, y si falla vuelve a la IA como error. El motor de reglas decide los números, no la IA                                                                                                                                              |
| Un reintento aplica daño dos veces                                      | **Idempotencia**: `evento.tool_use_id` único (si ya existe, se devuelve el resultado guardado) y se **reanuda** el turno con la conversación guardada, sin pedirle a la IA que decida de nuevo                                                                                        |
| Queda el estado a medias                                                | Cada herramienta aplica su cambio y su evento **en una transacción**                                                                                                                                                                                                                  |
| Dos escrituras simultáneas se pisan                                     | **Bloqueo optimista** con la columna `version` en personaje, combate y participante                                                                                                                                                                                                   |
| La IA entra en un bucle de herramientas y gasta de más                  | **Máximo 8 rondas** de herramientas por turno; si se pasa, cierra con un mensaje del sistema                                                                                                                                                                                          |
| Claude falla, tarda o se corta                                          | Stream con corte si queda 30 s callado, hasta 3 intentos (el SDK no reintenta un stream cortado a la mitad), y se manejan `max_tokens` y `refusal` (Haiku no tiene fallback automático). El jugador ve "el DM se trabó, reintentá" y el reintento es seguro gracias a la idempotencia |
| La memoria crece y sube el costo                                        | **Presupuesto de contexto**: biblia + resúmenes + últimos ~50 mensajes, debajo de 100K tokens. Se resume la escena al cerrarla                                                                                                                                                        |
| Costo descontrolado                                                     | El uso de tokens de cada llamada se guarda como evento `uso_ia`, con tope por sesión configurable                                                                                                                                                                                     |
| Spoilers visibles para los jugadores                                    | La biblia del mundo y la memoria del DM en tablas sin permiso de lectura                                                                                                                                                                                                              |
| Se corta el realtime                                                    | Al reconectar, el cliente **recarga el estado completo**, sin depender de eventos perdidos                                                                                                                                                                                            |
| Se filtran claves                                                       | API keys solo en el servidor (`server-only`), y `.env` fuera de git                                                                                                                                                                                                                   |
| Abuso del endpoint de turno                                             | Rate limit por jugador **contado en la base** (en serverless no hay memoria compartida) y mensaje de 2000 caracteres como máximo                                                                                                                                                      |
| Un jugador borra el navegador o cambia de celular y pierde su personaje | Auth anónima para entrar rápido, más la opción de **vincular un email** (link mágico gratis de Supabase) para recuperar la cuenta                                                                                                                                                     |
| Un PDF enorme o roto tira el servidor                                   | Máximo 5 MB, timeout al leerlo y error claro ("este PDF no tiene campos de formulario")                                                                                                                                                                                               |
| Turno largo en serverless                                               | La API responde 202 al instante y procesa con `after()` de Next.js. Hay que verificar el límite de duración del plan gratis                                                                                                                                                           |
| El esquema y el código se desincronizan                                 | Migraciones versionadas y tipos generados con `supabase gen types`, chequeados en CI                                                                                                                                                                                                  |
| Un cambio rompe las reglas                                              | Motor de reglas puro con tests unitarios, y CI que corre typecheck, lint y tests en cada PR                                                                                                                                                                                           |

## Integración con Claude

- Anthropic SDK oficial (`@anthropic-ai/sdk`), modelo en `DM_MODEL` (por defecto `claude-haiku-5-5`).
- **Bucle de herramientas manual y acotado**, no el tool runner, para controlar transacciones, idempotencia y el límite de rondas.
- Streaming de la narración para que el texto aparezca mientras se genera.
- **Prompt caching**: primero lo fijo (reglas del DM y definición de herramientas), después la biblia de la campaña y al final lo que cambia. Se verifica con `usage.cache_read_input_tokens`.
- La biblia del mundo se genera con salida estructurada (`output_config.format`) y se valida con Zod.
- `effort` se ajusta midiendo. Arrancamos en `low` para narración, que es más rápido y barato, y se sube si la calidad no alcanza.

## Estrategia de tests

| Nivel          | Qué                                                                                                                                                 | Herramienta       |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Unidad         | Motor de reglas completo, tablas aleatorias con semilla, parser de PDF                                                                              | Vitest            |
| DM sin gastar  | El bucle del DM con un **Llm falso** que devuelve `tool_use` guionados: verifica validación, idempotencia, límite de rondas y transacciones         | Vitest            |
| Base de datos  | Migraciones, constraints y **permisos RLS como usuario sin privilegios** (un jugador no ve campañas ajenas, la biblia ni mensajes secretos de otro) | PGlite            |
| Punta a punta  | Crear sala, unirse, importar PDF y jugar un turno                                                                                                   | Playwright        |
| Calidad del DM | Pocas escenas guionadas revisadas a mano antes de cambiar el prompt o el modelo                                                                     | Script + revisión |

## Revisión de ingeniería (plan-eng-review)

Hallazgos sobre la primera versión de estos documentos y qué se cambió:

| #   | Severidad | Hallazgo                                                                                                                                            | Cambio                                                              |
| --- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1   | P1        | `pg_advisory_xact_lock` no puede sostenerse durante la llamada a la IA a través del cliente REST de Supabase: cada llamada es su propia transacción | Tabla `turno` con índice único parcial como lease + latido          |
| 2   | P1        | La idempotencia por `tool_use_id` no cubre reintentar el turno entero: la IA genera ids nuevos y aplicaría el daño otra vez                         | El turno guarda `mensajes_ia` y se reanuda en lugar de repetirse    |
| 3   | P1        | Las transacciones por herramienta no son posibles con el cliente REST                                                                               | El servidor escribe con conexión directa a Postgres (`postgres.js`) |
| 4   | P1        | `unique (campania_id, perfil_id)` en personaje impedía crear uno nuevo si el anterior moría (modo reglas)                                           | Índice único parcial `where estado <> 'muerto'`                     |
| 5   | P1        | Con auth anónima, perder el navegador es perder el personaje                                                                                        | Vincular email opcional                                             |
| 6   | P2        | Una ventana de 3 s en memoria no funciona en serverless                                                                                             | Mensajes sin procesar marcados en la base (`turno_id is null`)      |
| 7   | P2        | El rate limit en memoria no funciona en serverless                                                                                                  | Conteo en la base                                                   |
| 8   | P2        | Faltaban tests de RLS (criterio de éxito de la skill de base de datos)                                                                              | Agregados; ya hay una prueba que pasa en PGlite                     |
| 9   | P2        | Faltaban límites al leer PDFs                                                                                                                       | 5 MB y timeout                                                      |

Verificado: el esquema corre en PGlite, y pasan las pruebas de "dos personajes vivos", "uno nuevo tras morir", "un solo turno en curso" y los cuatro casos de RLS.

## Pendiente de verificar

- Límite de duración de funciones en el plan gratis de Vercel para turnos largos del DM. Si no alcanza, se corre en la PC o en un host Node.
- La tabla de dificultad de encuentros: el SRD trae XP por valor de desafío pero no los umbrales de dificultad, así que hay que armar una tabla propia.
