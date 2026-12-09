# dnd-ia

Juego web de D&D 5e para jugar con amigos, con una IA como DM. Todo el mundo se genera al azar, cada jugador tiene su panel con su hoja de personaje y se le puede hablar al DM por voz.

- Visión del producto: [PLAN.md](PLAN.md)
- Arquitectura: [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md)
- Plan de desarrollo por fases: [docs/PLAN-DESARROLLO.md](docs/PLAN-DESARROLLO.md)
- Base de datos y DER (notación Chen): [docs/db/README.md](docs/db/README.md)

## Requisitos

- Node.js 24 o más nuevo
- Docker Desktop, para correr Supabase local (base, auth y tiempo real). Para publicarlo: una cuenta de Supabase (plan gratis)
- Acceso a la API de Claude: `ant auth login` en tu PC, o una `ANTHROPIC_API_KEY`

## Cómo correrlo

```bash
npm install
npx supabase start           # levanta Supabase local en Docker y aplica las migraciones
npx supabase status          # muestra la URL, la publishable key y la DB URL
cp .env.example .env.local   # y completá los valores con lo que mostró status
npm run dev                  # http://localhost:3000
```

Para probar una sala con dos jugadores en el mismo navegador, abrí uno en `http://localhost:3000` y otro en `http://127.0.0.1:3000`: tienen sesiones separadas.

Los tests que usan la base real (`src/modulos/campania/salas.test.ts`) se saltean si no hay `DATABASE_URL`. Para correrlos con Supabase local levantado:

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npx vitest run src/modulos/campania
```

## Scripts

| Comando                 | Qué hace                                                        |
| ----------------------- | --------------------------------------------------------------- |
| `npm run dev`           | Servidor de desarrollo                                          |
| `npm run check`         | Typecheck + lint + tests (tiene que pasar antes de cada commit) |
| `npm test`              | Solo los tests                                                  |
| `npm run build`         | Build de producción                                             |
| `npm run format`        | Formatea el código con Prettier                                 |
| `npm run der`           | Regenera los `.dot` del DER desde el modelo                     |
| `npx supabase db reset` | Borra la base local y vuelve a aplicar las migraciones          |

## Estructura

```
src/app/              rutas Next.js (pantallas y API)
src/modulos/          un módulo por área (reglas, dm, personajes, ...), cada uno con su index.ts
supabase/migrations/  esquema de la base como migraciones
supabase/esquema.test.ts  tests de constraints y permisos (RLS) en Postgres en memoria
docs/                 arquitectura, plan y base de datos
```

ESLint hace cumplir las fronteras: los módulos se importan solo por su `index.ts`, y `src/modulos/reglas` no puede usar nada con IO.

## Contenido

Las reglas, monstruos y conjuros vienen del SRD 5.1 de Wizards of the Coast, publicado bajo licencia CC-BY-4.0.
