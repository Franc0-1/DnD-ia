import type { Sql, TransactionSql } from "postgres";
import { db } from "@/modulos/db";
import { tieneReaccionPropia } from "@/modulos/reglas";
import { buscarConjuro } from "./conjuros";
import { conjurosListos, nombreDeConjuro } from "./nivel";
import { ErrorImportacion } from "./pdf";

export const PREFIJO_REACCION = "Con mi reacción: ";

/** Un combate se puede destrabar si el que tiene el turno no hizo nada en este rato. */
export const MINUTOS_SIN_JUGAR = 3;

/**
 * Si en el combate en curso le toca a otro jugador: quién tiene el turno, y si este personaje puede meterse con su
 * reacción (dejó una acción preparada o tiene un conjuro de reacción, y no la gastó en esta ronda). null si puede
 * hablar: es su turno, no hay combate, falta que tiren iniciativa o su personaje no está peleando.
 */
export async function turnoDeOtro(
  campaniaId: string,
  personajeId: string,
): Promise<{ de: string; reaccion: boolean } | null> {
  const [t] = await db()`select tp.nombre as de, yo.reaccion, p.conjuros, p.preparados, p.rasgos, p.clase,
        p.subclase, p.nivel, p.otras_clases, p.estado, p.efectos ? 'preparada' as preparada
    from combate co
    join participante t on t.id = co.orden[co.turno_idx + 1]
    join personaje tp on tp.id = t.personaje_id
    join participante yo on yo.combate_id = co.id and yo.personaje_id = ${personajeId}
    join personaje p on p.id = yo.personaje_id
    where co.campania_id = ${campaniaId} and co.estado = 'activo' and t.personaje_id <> ${personajeId}
      and not exists (select 1 from participante where combate_id = co.id and iniciativa is null)`;
  if (!t) {
    // En el turno de un enemigo la pelea espera a quien cayó y todavía puede reaccionar al golpe.
    const [r] = await db()`select p.nombre from tirada t join personaje p on p.id = t.personaje_id
      join combate co on co.campania_id = t.campania_id and co.estado = 'activo'
      where t.campania_id = ${campaniaId} and t.tipo = 'reaccion' and t.estado = 'pendiente'
        and (t.datos->'golpe'->>'cayo')::boolean and t.personaje_id <> ${personajeId} limit 1`;
    return r ? { de: r.nombre, reaccion: false } : null;
  }
  const conConjuro = conjurosListos(t as never).some((x) =>
    /reacci/i.test(buscarConjuro(nombreDeConjuro(x))?.tiempo ?? ""),
  );
  return {
    de: t.de,
    reaccion:
      !t.reaccion &&
      t.estado === "consciente" &&
      (t.preparada || conConjuro || tieneReaccionPropia(t as never)),
  };
}

/** Las tiradas por cuenta propia, en combate, solo en tu turno (las que pide el DM salen siempre). */
export async function exigirTurno(campaniaId: string, personajeId: string) {
  const otro = await turnoDeOtro(campaniaId, personajeId);
  if (otro)
    throw new ErrorImportacion(
      `Es el turno de ${otro.de}: ahora solo se tira lo que pide el DM. Esperá el tuyo.`,
    );
}

/**
 * Lo último que pasó en el combate `co` (un pedazo de SQL): un mensaje, un cambio en la pelea o algo que hizo quien
 * tiene el turno. Los demás eventos (el DM que falla, el mapa que se dibuja) no cuentan: no son nadie jugando.
 */
export const ultimaJugada = (sql: Sql | TransactionSql) => sql`greatest(co.updated_at,
  (select max(created_at) from mensaje where campania_id = co.campania_id),
  (select max(created_at) from evento where campania_id = co.campania_id and actor =
    (select personaje_id::text from participante where id = co.orden[co.turno_idx + 1])))`;
