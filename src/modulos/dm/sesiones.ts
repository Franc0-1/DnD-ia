import "server-only";
import type { TransactionSql } from "postgres";
import { z } from "zod";
import { db } from "@/modulos/db";
import type { Llm } from "@/modulos/ia";
import { resumirEscenas } from "./contexto";
import { registrarUso } from "./uso";

/** Si pasan más de estas horas sin jugar, lo próximo que se dice abre una sesión nueva. */
const PAUSA_HORAS = 4;

/**
 * La escena actual, creando la sesión 1 y la escena "El comienzo" la primera vez
 * (lo jugado hasta ahí pasa a esa escena, para que se resuma como las demás).
 */
export async function asegurarEscena(tx: TransactionSql, campaniaId: string) {
  const [s] = await tx<{ id: string; numero: number }[]>`select id, numero from sesion
    where campania_id = ${campaniaId} order by numero desc limit 1`;
  const sesion =
    s ??
    (
      await tx<{ id: string; numero: number }[]>`insert into sesion (campania_id, numero)
      values (${campaniaId}, 1) on conflict (campania_id, numero) do update set numero = 1
      returning id, numero`
    )[0]!;
  const [e] = await tx<{ id: string; orden: number; titulo: string }[]>`select id, orden, titulo from escena
    where sesion_id = ${sesion.id} order by orden desc limit 1`;
  if (e) return { sesion, escena: e };
  const [primera] = await tx<{ id: string; orden: number; titulo: string }[]>`insert into escena
    (sesion_id, orden, titulo) values (${sesion.id}, 1, 'El comienzo') returning id, orden, titulo`;
  await tx`update mensaje set escena_id = ${primera!.id} where campania_id = ${campaniaId} and escena_id is null`;
  return { sesion, escena: primera! };
}

const esquemaAnteriormente = z.object({
  texto: z.string().min(1).max(1500).describe("el resumen para leer en voz alta, de 3 a 6 frases"),
});

/**
 * Si el grupo vuelve después de una pausa larga, cierra la sesión anterior con su resumen y abre otra que
 * arranca con "Anteriormente en…", publicado en la mesa antes de que el DM responda. Devuelve si abrió una.
 * La llama procesarMesa con el turno ya tomado: no corre dos veces a la vez.
 */
export async function abrirSesionSiVolvieron(llm: Llm, campaniaId: string): Promise<boolean> {
  const sql = db();
  const [u] = await sql<{ ultima: Date | null }[]>`select max(created_at) as ultima from mensaje
    where campania_id = ${campaniaId} and turno_id is not null`;
  if (!u?.ultima || Date.now() - u.ultima.getTime() < PAUSA_HORAS * 3_600_000) return false;

  const { anterior, nueva } = await sql.begin(async (tx) => {
    const { sesion, escena } = await asegurarEscena(tx, campaniaId);
    await tx`update sesion set terminada_en = ${u.ultima} where id = ${sesion.id}`;
    const [s] = await tx<{ id: string }[]>`insert into sesion (campania_id, numero)
      values (${campaniaId}, ${sesion.numero + 1}) returning id`;
    // Se sigue donde quedaron: la escena nueva lleva el mismo título.
    const [e] = await tx<{ id: string }[]>`insert into escena (sesion_id, orden, titulo)
      values (${s!.id}, 1, ${escena.titulo}) returning id`;
    return { anterior: sesion, nueva: e!.id };
  });

  // La última escena de la sesión anterior ya quedó cerrada: se resume antes de contar la sesión.
  await resumirEscenas(llm, campaniaId);
  const escenas = await sql<{ titulo: string; resumen: string }[]>`select titulo, resumen from escena
    where sesion_id = ${anterior.id} and resumen is not null order by orden`;
  if (escenas.length === 0) return true;
  const [c] = await sql<{ nombre: string }[]>`select nombre from campania where id = ${campaniaId}`;
  let texto: string;
  try {
    const r = await llm.generarObjeto({
      system:
        "Escribís el «Anteriormente en…» de una partida de D&D, para leer al empezar la sesión siguiente. Español rioplatense, en pasado, con ritmo de narrador: lo importante que pasó, a quién conocieron y qué quedó pendiente. Sin inventar nada.",
      prompt: escenas.map((e) => `${e.titulo}: ${e.resumen}`).join("\n"),
      esquema: esquemaAnteriormente,
    });
    await registrarUso(campaniaId, "resumen", r.uso);
    texto = r.objeto.texto;
  } catch (e) {
    // Sin IA igual se recuerda algo: los resúmenes de escena tal cual.
    console.error("No se pudo escribir el Anteriormente en…", e);
    texto = escenas.map((e) => e.resumen).join(" ");
  }
  await sql`update sesion set resumen = ${texto} where id = ${anterior.id}`;
  await sql`insert into mensaje (campania_id, autor_tipo, contenido, escena_id)
    values (${campaniaId}, 'dm', ${`Anteriormente en ${c!.nombre}…\n\n${texto}`}, ${nueva})`;
  return true;
}
