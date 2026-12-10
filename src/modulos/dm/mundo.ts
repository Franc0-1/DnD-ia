import "server-only";
import { z } from "zod";
import { db } from "@/modulos/db";
import type { Llm } from "@/modulos/ia";
import {
  ALTO_MUNDO,
  ANCHO_MUNDO,
  BIOMAS,
  conectar,
  lugarLibre,
  NIEBLA,
  terreno,
  TIPOS_LUGAR,
  trazarCamino,
  ubicarLugares,
  visible,
  type Bioma,
  type Punto,
  type TipoLugar,
} from "@/modulos/reglas";
import type { Biblia } from "./biblia";
import { ErrorHerramienta, herramienta, normalizar, type Contexto } from "./herramienta";

type Consulta = Contexto["tx"] | ReturnType<typeof db>;
import { registrarUso } from "./uso";

const MAX_LUGARES = 30;

// Los números van sin mínimo ni máximo: si la IA se pasa, se acomoda al mapa en vez de fallar.
export const esquemaLugares = z.object({
  lugares: z
    .array(
      z.object({
        nombre: z.string().min(1).max(60),
        tipo: z.enum(TIPOS_LUGAR),
        bioma: z.enum(BIOMAS).describe("el terreno que lo rodea"),
        descripcion: z.string().min(1).max(300).describe("lo que se ve al llegar; sin secretos"),
        x: z.number().describe(`columna: 0 es el oeste, ${ANCHO_MUNDO - 1} el este`),
        y: z.number().describe(`fila: 0 es el norte, ${ALTO_MUNDO - 1} el sur`),
      }),
    )
    .min(2)
    .describe("de 6 a 10 lugares; el primero es el lugar inicial de la biblia"),
  caminos: z
    .array(z.object({ desde: z.string(), hasta: z.string() }))
    .describe("los caminos entre lugares, por nombre; que se pueda llegar a todos"),
});
type Lugares = z.infer<typeof esquemaLugares>;

const SYSTEM = `Dibujás el mapa de la región de una campaña de D&D a partir de su biblia secreta.
Lugares con nombres propios originales, repartidos por todo el mapa (${ANCHO_MUNDO} columnas por ${ALTO_MUNDO} filas), con su terreno.
Incluí el lugar inicial, los lugares de los actos y de los encuentros. La descripción es lo que ven al llegar: nunca un secreto.
Español rioplatense.`;

/**
 * Arma los lugares de la región a partir de la biblia, una sola vez por campaña. Se llama al abrir la mesa:
 * si otra pantalla ya lo está armando, o falló hace menos de 10 minutos, no hace nada (cada intento cuesta).
 */
export async function prepararLugares(llm: Llm, campaniaId: string): Promise<void> {
  await db().begin(async (tx) => {
    const [{ libre }] =
      (await tx`select pg_try_advisory_xact_lock(hashtext(${`lugares:${campaniaId}`})) as libre`) as unknown as [
        { libre: boolean },
      ];
    if (!libre) return;
    const [c] = await tx<{ biblia: Biblia | null; lugares: number; fallo: boolean }[]>`
      select s.biblia, (select count(*)::int from ubicacion u where u.campania_id = ${campaniaId}) as lugares,
        exists (select 1 from evento e where e.campania_id = ${campaniaId} and e.tipo = 'mapa_error'
          and e.created_at > now() - interval '10 minutes') as fallo
      from campania c left join campania_secreto s on s.campania_id = c.id where c.id = ${campaniaId}`;
    if (!c?.biblia || c.lugares > 0 || c.fallo) return;
    try {
      const { objeto, uso } = await llm.generarObjeto({
        system: SYSTEM,
        prompt: `Biblia de la campaña:\n${JSON.stringify(c.biblia)}\n\nEl primer lugar tiene que ser «${c.biblia.lugarInicial.nombre}».`,
        esquema: esquemaLugares,
      });
      await registrarUso(campaniaId, "mundo", uso);
      await guardarLugares(tx, campaniaId, objeto);
    } catch (e) {
      console.error("No se pudo armar el mapa", e);
      await db()`insert into evento (campania_id, tipo, actor, datos)
        values (${campaniaId}, 'mapa_error', 'sistema', ${db().json({ error: String(e) })})`;
    }
  });
}

/** Guarda los lugares y caminos, y pone al grupo en el primero. */
async function guardarLugares(tx: Contexto["tx"], campaniaId: string, { lugares, caminos }: Lugares) {
  const unicos = lugares
    .filter((l, i) => lugares.findIndex((o) => normalizar(o.nombre) === normalizar(l.nombre)) === i)
    .slice(0, MAX_LUGARES);
  const puntos = ubicarLugares(unicos);
  const indice = (nombre: string) => unicos.findIndex((l) => normalizar(l.nombre) === normalizar(nombre));
  const pares = caminos
    .map((c): [number, number] => [indice(c.desde), indice(c.hasta)])
    .filter(([a, b]) => a >= 0 && b >= 0 && a !== b);
  const ids: string[] = [];
  for (const [i, l] of unicos.entries()) {
    const [u] = await tx`insert into ubicacion (campania_id, nombre, tipo, bioma, descripcion, x, y, visitada)
      values (${campaniaId}, ${l.nombre}, ${l.tipo}, ${l.bioma}, ${l.descripcion}, ${puntos[i]!.x}, ${puntos[i]!.y}, ${i === 0})
      returning id`;
    ids.push(u!.id);
  }
  for (const [a, b] of [...pares, ...conectar(puntos, pares)])
    await tx`insert into camino (campania_id, desde, hasta) values (${campaniaId}, ${ids[a]!}, ${ids[b]!})
      on conflict do nothing`;
  await tx`update campania set ubicacion_id = ${ids[0]!} where id = ${campaniaId}`;
  // Avisa a las pantallas para que aparezca el mapa.
  await tx`insert into evento (campania_id, tipo, actor, datos)
    values (${campaniaId}, 'mapa', 'sistema', ${tx.json({ lugares: unicos.length })})`;
}

interface Fila extends Punto {
  id: string;
  nombre: string;
  tipo: TipoLugar;
  bioma: Bioma;
  descripcion: string | null;
  visitada: boolean;
}

async function cargar(sql: Consulta, campaniaId: string) {
  const lugares = await sql<Fila[]>`select id, nombre, tipo, bioma, descripcion, visitada, x, y from ubicacion
    where campania_id = ${campaniaId} order by created_at, nombre`;
  const caminos = await sql<{ desde: string; hasta: string }[]>`select desde, hasta from camino
    where campania_id = ${campaniaId}`;
  const [c] = await sql<{ ubicacion_id: string | null; semilla: string }[]>`
    select ubicacion_id, semilla from campania where id = ${campaniaId}`;
  const pos = new Map(lugares.map((l, i) => [l.id, i]));
  const pares = caminos.map((k): [number, number] => [pos.get(k.desde)!, pos.get(k.hasta)!]);
  const vecinos = (i: number) => pares.flatMap(([a, b]) => (a === i ? [b] : b === i ? [a] : []));
  return { lugares, pares, vecinos, actual: c?.ubicacion_id ?? null, semilla: Number(c?.semilla ?? 0) };
}

export interface MapaMundo {
  ancho: number;
  alto: number;
  /** Fila por fila; NIEBLA donde el grupo no ve, AGUA, o la baldosa de la hoja. */
  suelo: number[];
  adorno: number[];
  /** Los visitados con nombre; los vecinos sin visitar, solo «?» (sin nombre: no se adelanta nada). */
  lugares: {
    nombre: string | null;
    tipo: TipoLugar | null;
    descripcion: string | null;
    x: number;
    y: number;
    aca: boolean;
  }[];
  /** Las casillas de los caminos que el grupo conoce, para que los muñecos caminen por ellos. */
  caminos: Punto[][];
  /** Los personajes en pie, para dibujar su muñeco. */
  grupo: { nombre: string; clase: string }[];
}

/** El mapa como lo ve el grupo: sin spoilers de lo que no conocen. null si la campaña todavía no tiene lugares. */
export async function verMundo(campaniaId: string): Promise<MapaMundo | null> {
  const m = await cargar(db(), campaniaId);
  if (m.lugares.length === 0) return null;
  const visitados = new Set(m.lugares.flatMap((l, i) => (l.visitada ? [i] : [])));
  const conocidos = new Set([...visitados, ...[...visitados].flatMap(m.vecinos)]);
  const paresVistos = m.pares.filter(([a, b]) => visitados.has(a) || visitados.has(b));
  const caminos = paresVistos.map(([a, b]) => trazarCamino(m.lugares[a]!, m.lugares[b]!));
  const t = terreno(m.semilla, m.lugares, m.pares);
  const ve = visible(
    [...visitados].map((i) => m.lugares[i]!),
    caminos,
  );
  // De los que no visitaron no se ve qué son (en su casilla va el «?»), y de los demás, nada.
  for (const [i, l] of m.lugares.entries()) if (!visitados.has(i)) t.adorno[l.y * ANCHO_MUNDO + l.x] = -1;
  return {
    ancho: ANCHO_MUNDO,
    alto: ALTO_MUNDO,
    suelo: t.suelo.map((s, k) => (ve[k] ? s : NIEBLA)),
    adorno: t.adorno.map((a, k) => (ve[k] ? a : -1)),
    lugares: [...conocidos].map((i) => {
      const l = m.lugares[i]!;
      const conoce = visitados.has(i);
      return {
        nombre: conoce ? l.nombre : null,
        tipo: conoce ? l.tipo : null,
        descripcion: conoce ? l.descripcion : null,
        x: l.x,
        y: l.y,
        aca: l.id === m.actual,
      };
    }),
    caminos,
    grupo: await db()<{ nombre: string; clase: string }[]>`select nombre, clase from personaje
      where campania_id = ${campaniaId} and estado <> 'muerto' order by created_at`,
  };
}

/** El mapa en texto, para el DM (que lo ve entero). */
export async function textoMundo(sql: Consulta, campaniaId: string): Promise<string | null> {
  const m = await cargar(sql, campaniaId);
  if (m.lugares.length === 0) return null;
  const i = m.lugares.findIndex((l) => l.id === m.actual);
  const nombre = (j: number) => `${m.lugares[j]!.nombre}${m.lugares[j]!.visitada ? "" : " (sin visitar)"}`;
  return [
    i >= 0
      ? `Mapa: el grupo está en ${m.lugares[i]!.nombre} (${m.lugares[i]!.tipo}). Caminos desde acá a: ${m.vecinos(i).map(nombre).join(", ") || "ninguno"}.`
      : "Mapa: el grupo no está en ningún lugar del mapa.",
    `Lugares de la región: ${m.lugares.map((l) => `${l.nombre} (${l.tipo}, ${l.bioma}${l.visitada ? ", visitado" : ""})`).join("; ")}.`,
  ].join("\n");
}

const nombreLugar = z.string().min(1).max(60).describe("El nombre del lugar, como figura en el mapa");

export const HERRAMIENTAS_MUNDO = [
  herramienta(
    "viajar",
    "El grupo llega a otro lugar del mapa: los muñecos caminan hasta ahí y el lugar queda visitado (los jugadores ven su nombre y los caminos que salen de él). Usala cuando llegan, no cuando lo deciden.",
    z.object({ lugar: nombreLugar }),
    async (c, e) => {
      const m = await cargar(c.tx, c.campaniaId);
      const i = m.lugares.findIndex((l) => normalizar(l.nombre) === normalizar(e.lugar));
      if (i < 0)
        throw new ErrorHerramienta(
          `No hay ningún lugar "${e.lugar}" en el mapa. Lugares: ${m.lugares.map((l) => l.nombre).join(", ")}. Si es nuevo, agregalo antes con anotar_lugar.`,
        );
      const l = m.lugares[i]!;
      await c.tx`update ubicacion set visitada = true where id = ${l.id}`;
      await c.tx`update campania set ubicacion_id = ${l.id} where id = ${c.campaniaId}`;
      return {
        llegaron: l.nombre,
        descripcion: l.descripcion,
        caminos_a: m.vecinos(i).map((j) => m.lugares[j]!.nombre),
      };
    },
  ),
  herramienta(
    "anotar_lugar",
    "Agrega al mapa un lugar nuevo que no estaba (lo inventaste o lo descubrieron), con un camino desde uno que ya existe. Aparece como «?» hasta que viajen ahí.",
    z.object({
      nombre: z.string().min(1).max(60),
      tipo: z.enum(TIPOS_LUGAR),
      bioma: z.enum(BIOMAS).describe("el terreno que lo rodea"),
      descripcion: z.string().min(1).max(300).describe("lo que se ve al llegar; sin secretos"),
      cerca_de: nombreLugar.describe("El lugar del mapa del que sale el camino"),
      direccion: z
        .enum(["norte", "sur", "este", "oeste"])
        .optional()
        .describe("Hacia dónde queda desde cerca_de"),
    }),
    async (c, e) => {
      const m = await cargar(c.tx, c.campaniaId);
      if (m.lugares.length >= MAX_LUGARES)
        throw new ErrorHerramienta(`El mapa ya tiene ${MAX_LUGARES} lugares: usá los que hay.`);
      if (m.lugares.some((l) => normalizar(l.nombre) === normalizar(e.nombre)))
        throw new ErrorHerramienta(`"${e.nombre}" ya está en el mapa.`);
      const origen = m.lugares.find((l) => normalizar(l.nombre) === normalizar(e.cerca_de));
      if (!origen)
        throw new ErrorHerramienta(
          `No hay ningún lugar "${e.cerca_de}" en el mapa. Lugares: ${m.lugares.map((l) => l.nombre).join(", ")}.`,
        );
      const [dx, dy] = { norte: [0, -4], sur: [0, 4], este: [4, 0], oeste: [-4, 0] }[e.direccion ?? "este"];
      const p = lugarLibre({ x: origen.x + dx!, y: origen.y + dy! }, m.lugares);
      const [u] = await c.tx`insert into ubicacion (campania_id, nombre, tipo, bioma, descripcion, x, y)
        values (${c.campaniaId}, ${e.nombre}, ${e.tipo}, ${e.bioma}, ${e.descripcion}, ${p.x}, ${p.y}) returning id`;
      await c.tx`insert into camino (campania_id, desde, hasta) values (${c.campaniaId}, ${origen.id}, ${u!.id})`;
      return { lugar: e.nombre, camino_desde: origen.nombre };
    },
  ),
];
