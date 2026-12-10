import "server-only";
import { z } from "zod";
import { db } from "@/modulos/db";
import { ErrorHerramienta, herramienta, type Contexto } from "./herramienta";

/** El acertijo abierto de la campaña, con todo (para el DM). */
export async function acertijoAbierto(q: Contexto["tx"] | ReturnType<typeof db>, campaniaId: string) {
  const [a] = await q`select id, titulo, enunciado, solucion, pistas, pistas_dadas from acertijo
    where campania_id = ${campaniaId} and estado = 'abierto'`;
  return a as
    | {
        id: string;
        titulo: string;
        enunciado: string;
        solucion: string;
        pistas: string[];
        pistas_dadas: number;
      }
    | undefined;
}

async function abierto(c: Contexto) {
  const a = await acertijoAbierto(c.tx, c.campaniaId);
  if (!a) throw new ErrorHerramienta("No hay ningún acertijo abierto.");
  return a;
}

/** Herramientas del DM para acertijos: el enunciado y las pistas quedan a la vista de la mesa; la solución, no. */
export const HERRAMIENTAS_ACERTIJOS = [
  herramienta(
    "plantear_acertijo",
    "Plantea un acertijo o un mecanismo para resolver (una inscripción, una puerta con símbolos, una pregunta de una esfinge). Los jugadores ven el enunciado en su panel; la solución queda guardada para vos. Uno a la vez.",
    z.object({
      titulo: z.string().min(1).max(80),
      enunciado: z
        .string()
        .min(1)
        .max(800)
        .describe("Lo que ven y leen los jugadores, con todo lo necesario para resolverlo"),
      solucion: z.string().min(1).max(300).describe("La respuesta o la acción que lo resuelve. Secreta"),
      pistas: z
        .array(z.string().min(1).max(200))
        .min(1)
        .max(3)
        .describe("De la más sutil a la más clara, para cuando se traban"),
    }),
    async (c, e) => {
      const ya = await acertijoAbierto(c.tx, c.campaniaId);
      if (ya)
        throw new ErrorHerramienta(
          `Ya hay un acertijo abierto: ${ya.titulo}. Cerralo con cerrar_acertijo antes.`,
        );
      await c.tx`insert into acertijo (campania_id, titulo, enunciado, solucion, pistas)
        values (${c.campaniaId}, ${e.titulo}, ${e.enunciado}, ${e.solucion}, ${e.pistas})`;
      return {
        acertijo: e.titulo,
        pistas: e.pistas.length,
        recordatorio: "No digas la solución ni la insinúes en la narración: que la descubran ellos.",
      };
    },
  ),
  herramienta(
    "dar_pista",
    "Muestra la próxima pista del acertijo abierto a toda la mesa: cuando alguien pasa una prueba de Investigación, Historia o Arcanos, o cuando se traban.",
    z.object({}),
    async (c) => {
      const a = await abierto(c);
      if (a.pistas_dadas >= a.pistas.length)
        throw new ErrorHerramienta("Ya diste todas las pistas: ayudalos narrando o dejá que lo abandonen.");
      await c.tx`update acertijo set pistas_dadas = pistas_dadas + 1, updated_at = now() where id = ${a.id}`;
      return {
        acertijo: a.titulo,
        pista: a.pistas[a.pistas_dadas]!,
        quedan: a.pistas.length - a.pistas_dadas - 1,
      };
    },
  ),
  herramienta(
    "cerrar_acertijo",
    "Cierra el acertijo abierto: resuelto (alguien dio con la solución, aunque la diga con otras palabras) o abandonado.",
    z.object({ resuelto: z.boolean() }),
    async (c, e) => {
      const a = await abierto(c);
      await c.tx`update acertijo set estado = ${e.resuelto ? "resuelto" : "abandonado"}, updated_at = now()
        where id = ${a.id}`;
      return { acertijo: a.titulo, resuelto: e.resuelto, solucion: a.solucion };
    },
  ),
];
