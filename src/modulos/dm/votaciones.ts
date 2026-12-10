import "server-only";
import type { TransactionSql } from "postgres";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";

/** La votación abierta de la campaña, con los votos por opción y quién falta. null si no hay. */
export async function votacionAbierta(sql: TransactionSql | ReturnType<typeof db>, campaniaId: string) {
  const [v] = await sql<{ id: string; pregunta: string; opciones: string[] }[]>`select id, pregunta, opciones
    from votacion where campania_id = ${campaniaId} and estado = 'abierta' order by created_at desc limit 1`;
  if (!v) return null;
  const votos = await sql<{ personaje_id: string; nombre: string; opcion: number | null }[]>`
    select p.id as personaje_id, p.nombre, vo.opcion from personaje p
    left join voto vo on vo.personaje_id = p.id and vo.votacion_id = ${v.id}
    where p.campania_id = ${campaniaId} and p.estado <> 'muerto' order by p.created_at`;
  return {
    ...v,
    opciones: v.opciones.map((texto, i) => ({
      texto,
      votos: votos.filter((x) => x.opcion === i).map((x) => x.nombre),
    })),
    votos,
    faltan: votos.filter((x) => x.opcion === null).map((x) => x.nombre),
  };
}

/**
 * Cierra la votación y deja el resultado en la mesa como mensaje del sistema.
 * `paraElDm`: el mensaje queda sin procesar y dispara un turno del DM. Si la cierra el propio DM
 * (cerrar_votacion), ya sabe el resultado: queda como parte del turno en curso.
 */
export async function cerrarVotacion(tx: TransactionSql, campaniaId: string, paraElDm: boolean) {
  const v = await votacionAbierta(tx, campaniaId);
  if (!v) return null;
  await tx`update votacion set estado = 'cerrada' where id = ${v.id}`;
  const max = Math.max(...v.opciones.map((o) => o.votos.length));
  const ganadoras = v.opciones.filter((o) => o.votos.length === max);
  const detalle = v.opciones
    .map((o) => `«${o.texto}»: ${o.votos.length}${o.votos.length ? ` (${o.votos.join(", ")})` : ""}`)
    .join("; ");
  const total = v.votos.length - v.faltan.length;
  const resultado =
    max === 0
      ? "nadie votó"
      : ganadoras.length > 1
        ? `empate entre ${ganadoras.map((o) => `«${o.texto}»`).join(" y ")}`
        : `ganó «${ganadoras[0]!.texto}» con ${max} de ${total} votos`;
  const texto = `Votación «${v.pregunta}»: ${resultado}. ${detalle}.${v.faltan.length ? ` No votaron: ${v.faltan.join(", ")}.` : ""}`;
  await tx`insert into mensaje (campania_id, autor_tipo, contenido, turno_id)
    values (${campaniaId}, 'sistema', ${texto}, ${paraElDm ? null : tx`(select id from turno where campania_id = ${campaniaId} and estado = 'en_curso')`})`;
  return { texto, ganadora: ganadoras.length === 1 && max > 0 ? ganadoras[0]!.texto : null };
}

/**
 * Un jugador vota (o cambia su voto) en la votación abierta. Cuando votaron todos los personajes vivos,
 * se cierra y el resultado le llega al DM. Devuelve la campaña y si se cerró, para llamar a procesarMesa.
 */
export async function votar(
  perfilId: string,
  codigoSala: string,
  opcion: number,
): Promise<{ campaniaId: string; cerrada: boolean }> {
  return db().begin(async (tx) => {
    const [p] = await tx`select p.id, p.campania_id from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado <> 'muerto'`;
    if (!p) throw new ErrorSala("Para votar necesitás un personaje en esta sala.");
    // El candado sobre la votación ordena a los que votan a la vez: el último cierra una sola vez.
    const [v] = await tx`select id, opciones from votacion where campania_id = ${p.campania_id}
      and estado = 'abierta' order by created_at desc limit 1 for update`;
    if (!v) throw new ErrorSala("Esa votación ya se cerró.");
    if (!Number.isInteger(opcion) || opcion < 0 || opcion >= v.opciones.length)
      throw new ErrorSala("Esa opción no existe.");
    await tx`insert into voto (votacion_id, personaje_id, opcion) values (${v.id}, ${p.id}, ${opcion})
      on conflict (votacion_id, personaje_id) do update set opcion = excluded.opcion`;
    // El evento avisa a la mesa por Realtime para que todos vean el voto.
    await tx`insert into evento (campania_id, tipo, actor, datos)
      values (${p.campania_id}, 'voto', ${p.id}, ${tx.json({ votacion: v.id, opcion })})`;
    const abierta = await votacionAbierta(tx, p.campania_id);
    const cerrada = abierta!.faltan.length === 0;
    if (cerrada) await cerrarVotacion(tx, p.campania_id, true);
    return { campaniaId: p.campania_id, cerrada };
  });
}

/** Un jugador propone una votación al grupo (sin pasar por el DM). El resultado le llega al DM como siempre. */
export async function proponerVotacion(
  perfilId: string,
  codigoSala: string,
  pregunta: string,
  opciones: string[],
): Promise<string> {
  return db().begin(async (tx) => {
    const [p] =
      await tx`select p.id, p.nombre, p.campania_id from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and c.estado = 'activa'
        and p.perfil_id = ${perfilId} and p.estado <> 'muerto'`;
    if (!p) throw new ErrorSala("Para proponer una votación necesitás un personaje en esta sala.");
    // El candado sobre la campaña evita dos votaciones abiertas a la vez.
    await tx`select 1 from campania where id = ${p.campania_id} for update`;
    const abierta = await votacionAbierta(tx, p.campania_id);
    if (abierta) throw new ErrorSala(`Ya hay una votación abierta: «${abierta.pregunta}».`);
    await tx`insert into votacion (campania_id, pregunta, opciones) values (${p.campania_id}, ${pregunta}, ${opciones})`;
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'aviso', ${p.id},
      ${tx.json({ texto: `${p.nombre} propuso una votación: ${pregunta}` })})`;
    return p.campania_id as string;
  });
}
