import "server-only";
import { z } from "zod";
import { tirarIngredientes, type Ingredientes } from "@/modulos/campania";
import { db } from "@/modulos/db";
import type { Llm, Uso } from "@/modulos/ia";
import { registrarUso } from "./uso";

const texto = z.string().min(1);

/** El mundo secreto de la campaña. Solo lo lee el DM; los jugadores lo descubren jugando. */
export const esquemaBiblia = z.object({
  titulo: texto,
  premisa: texto.describe("2 o 3 frases que se les pueden contar a los jugadores al empezar"),
  lugarInicial: z.object({ nombre: texto, descripcion: texto }),
  villano: z.object({ nombre: texto, quiere: texto, metodo: texto, secreto: texto }),
  actos: z
    .array(z.object({ titulo: texto, objetivo: texto, escenas: z.array(texto).min(1) }))
    .min(1)
    .describe("3 actos"),
  pnj: z
    .array(z.object({ nombre: texto, rol: texto, quiere: texto, secreto: texto }))
    .min(1)
    .describe("4 a 6 personajes no jugadores"),
  encuentros: z
    .array(
      z.object({
        nombre: texto,
        lugar: texto,
        monstruos: texto.describe("monstruos del SRD 5.1 con cantidad, por ejemplo '4 goblins'"),
        dificultad: z.enum(["facil", "media", "dificil", "mortal"]),
      }),
    )
    .min(1)
    .describe("4 a 6 encuentros"),
  secretos: z.array(texto).min(1).describe("pistas que los jugadores pueden descubrir"),
  giro: texto,
});
export type Biblia = z.infer<typeof esquemaBiblia>;

const SYSTEM = `Sos quien diseña campañas cortas de D&D 5e para un grupo de amigos que nunca jugó.
Escribís en español rioplatense, claro y concreto, sin jerga de reglas.
La campaña empieza en nivel 1 y dura unas pocas sesiones.
Usá solo monstruos del SRD 5.1, con desafío acorde a personajes de nivel 1 a 3.
Los ingredientes que te dan son obligatorios: el mundo tiene que girar alrededor de ellos.
Nombres propios originales; nada de personajes ni lugares de libros, películas o juegos existentes.`;

export function generarBiblia(llm: Llm, ingredientes: Ingredientes): Promise<{ objeto: Biblia; uso: Uso }> {
  const lista = Object.entries(ingredientes)
    .map(([tabla, valor]) => `- ${tabla}: ${valor}`)
    .join("\n");
  return llm.generarObjeto({
    system: SYSTEM,
    prompt: `Armá la biblia de la campaña con estos ingredientes:\n${lista}`,
    esquema: esquemaBiblia,
  });
}

/**
 * Genera el mundo de la sala una sola vez y lo guarda; si ya existe, lo devuelve sin llamar a la IA.
 * Se puede llamar de nuevo sin riesgo (al crear la sala y otra vez cuando arranca el DM).
 */
export async function prepararMundo(llm: Llm, codigoSala: string): Promise<Biblia> {
  const sql = db();
  const [c] = await sql<{ id: string; semilla: string; biblia: Biblia | null }[]>`
    select c.id, c.semilla, s.biblia from campania c
    left join campania_secreto s on s.campania_id = c.id
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null`;
  if (!c) throw new Error(`No existe la sala ${codigoSala}.`);
  if (c.biblia) return c.biblia;

  const ingredientes = tirarIngredientes(Number(c.semilla));
  const { objeto: biblia, uso } = await generarBiblia(llm, ingredientes);
  await registrarUso(c.id, "mundo", uso);
  // Si dos llamadas generan a la vez, queda la primera que se guardó y ambas devuelven esa.
  await sql`insert into campania_secreto ${sql({ campania_id: c.id, ingredientes: sql.json(ingredientes), biblia: sql.json(biblia) })}
    on conflict (campania_id) do nothing`;
  const [guardada] = await sql<{ biblia: Biblia }[]>`
    select biblia from campania_secreto where campania_id = ${c.id}`;
  return guardada!.biblia;
}
