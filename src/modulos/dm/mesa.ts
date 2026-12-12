import "server-only";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import type { Llm } from "@/modulos/ia";
import { rngDelSistema, type Rng } from "@/modulos/reglas";
import { resumirEscenas } from "./contexto";
import { abrirSesionSiVolvieron, asegurarEscena } from "./sesiones";
import { correrTurno } from "./turno";

const MAX_MENSAJE = 2000;

/**
 * Deja el mensaje de un jugador en la mesa, sin procesar (turno_id null). Habla su personaje.
 * Devuelve la campaña, para llamar a procesarMesa después.
 * `secreto`: solo lo ven su jugador y el DM (destinatario = su propio personaje).
 */
export async function enviarMensaje(
  perfilId: string,
  codigoSala: string,
  texto: string,
  secreto = false,
): Promise<string> {
  const contenido = texto.trim();
  if (!contenido || contenido.length > MAX_MENSAJE) {
    throw new ErrorSala(`El mensaje tiene que tener entre 1 y ${MAX_MENSAJE} caracteres.`);
  }
  // «Tiré …» solo lo escribe el sistema al tirar con los botones: así el DM sabe que esos números son de verdad.
  if (/^tir[ée]\s/iu.test(contenido))
    throw new ErrorSala(
      "Los dados se tiran con los botones: cuando el DM te pide una tirada, te aparece para tocarla.",
    );
  const [p] = await db()`select p.id, p.campania_id, c.estado from personaje p
    join campania c on c.id = p.campania_id
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null
      and p.perfil_id = ${perfilId} and p.estado <> 'muerto'`;
  if (!p) throw new ErrorSala("Para hablarle al DM necesitás un personaje en esta sala.");
  if (p.estado !== "activa")
    throw new ErrorSala("Esta campaña está archivada: quien la creó la puede reactivar desde el inicio.");
  await db()`insert into mensaje (campania_id, autor_tipo, personaje_id, destinatario_id, contenido)
    values (${p.campania_id}, 'jugador', ${p.id}, ${secreto ? p.id : null}, ${contenido})`;
  return p.campania_id;
}

/**
 * «Reintentar» después de «El DM se trabó»: los mensajes de ese turno vuelven a la fila (sin escribirlos de
 * nuevo) y se borra el aviso. Solo si lo último de la mesa sigue siendo ese aviso: si la charla siguió, no.
 * Devuelve la campaña, para correr el DM.
 */
export async function reintentarTurno(perfilId: string, codigoSala: string): Promise<string> {
  return db().begin(async (tx) => {
    const [p] = await tx`select p.campania_id from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and c.estado = 'activa'
        and p.perfil_id = ${perfilId} and p.estado <> 'muerto'`;
    if (!p) throw new ErrorSala("Para reintentar necesitás un personaje en esta sala.");
    const [ultimo] = await tx`select m.turno_id, m.autor_tipo, t.estado from mensaje m
      left join turno t on t.id = m.turno_id
      where m.campania_id = ${p.campania_id} order by m.created_at desc limit 1 for update of m`;
    if (ultimo?.autor_tipo !== "sistema" || ultimo.estado !== "fallido")
      throw new ErrorSala("La mesa ya siguió: escribí de nuevo lo que querías hacer.");
    await tx`delete from mensaje where turno_id = ${ultimo.turno_id} and autor_tipo = 'sistema'`;
    const r = await tx`update mensaje set turno_id = null
      where turno_id = ${ultimo.turno_id} and autor_tipo = 'jugador'`;
    if (r.count === 0) throw new ErrorSala("No quedó nada para reintentar: escribí de nuevo.");
    return p.campania_id as string;
  });
}

/**
 * Procesa los mensajes pendientes de la mesa, un turno a la vez por campaña.
 * Todos los que reciben un mensaje la llaman; solo quien consigue el turno (índice único) trabaja,
 * espera la ventana para juntar a los que hablan casi a la vez, y repite mientras queden mensajes.
 * Devuelve cuántos turnos corrió (0 si otro ya estaba procesando).
 */
export async function procesarMesa(
  llm: Llm,
  campaniaId: string,
  o: { ventanaMs?: number; rng?: Rng } = {},
): Promise<number> {
  const sql = db();
  let turnos = 0;
  for (;;) {
    // Un proceso que murió deja su turno sin latido: pasados 2 minutos se da por perdido y la mesa sigue.
    await sql`update turno set estado = 'fallido', error = 'Sin latido por más de 2 minutos'
      where campania_id = ${campaniaId} and estado = 'en_curso' and updated_at < now() - interval '2 minutes'`;
    // Sin procesar: lo que dicen los jugadores y los avisos para el DM (el resultado de una votación).
    const [pendiente] = await sql`select 1 from mensaje
      where campania_id = ${campaniaId} and turno_id is null and autor_tipo <> 'dm' limit 1`;
    if (!pendiente) return turnos;
    const [t] = await sql`insert into turno (campania_id) values (${campaniaId})
      on conflict (campania_id) where estado = 'en_curso' do nothing returning id`;
    if (!t) return turnos; // Otro proceso tiene el turno; al terminar vuelve a mirar los pendientes.
    // Desde el primer turno hay sesión y escena, para que la crónica y los resúmenes cuenten todo lo jugado.
    // Si volvieron después de una pausa larga: sesión nueva con su "Anteriormente en…" antes de responder.
    await sql
      .begin((tx) => asegurarEscena(tx, campaniaId))
      .then(() => abrirSesionSiVolvieron(llm, campaniaId))
      .catch((e) => console.error("No se pudo abrir la sesión", e));

    await new Promise((r) => setTimeout(r, o.ventanaMs ?? 3000));
    const mensajes = await sql<{ nombre: string; contenido: string; secreto: boolean }[]>`
      with primero as (
        select destinatario_id from mensaje
        where campania_id = ${campaniaId} and turno_id is null and autor_tipo <> 'dm'
        order by created_at limit 1
      ), tomados as (
        -- Los públicos van juntos; los secretos de cada jugador, en su propio turno privado.
        update mensaje set turno_id = ${t.id}
        where campania_id = ${campaniaId} and turno_id is null and autor_tipo <> 'dm'
          and destinatario_id is not distinct from (select destinatario_id from primero)
        returning personaje_id, contenido, created_at, destinatario_id
      )
      select coalesce(p.nombre, 'Mesa') as nombre, tomados.contenido, tomados.destinatario_id is not null as secreto
      from tomados left join personaje p on p.id = tomados.personaje_id
      order by tomados.created_at`;
    const pedido = mensajes
      .map((m) => `${m.nombre}${m.secreto ? " (en secreto, solo a vos)" : ""}: ${m.contenido}`)
      .join("\n");
    await sql`update turno set mensajes_ia = ${sql.json([{ role: "user", content: pedido }])}, updated_at = now()
      where id = ${t.id}`;

    try {
      await correrTurno(llm, t.id, o.rng ?? rngDelSistema);
    } catch (e) {
      // Los efectos ya aplicados quedan; los jugadores reintentan escribiendo de nuevo.
      console.error("Falló el turno del DM", e);
      await sql.begin(async (tx) => {
        const r =
          await tx`update turno set estado = 'fallido', error = ${String(e).slice(0, 500)}, updated_at = now()
          where id = ${t.id} and estado = 'en_curso'`;
        // Si ya no estaba en curso, otro proceso lo dio por perdido y la mesa siguió sin este.
        if (r.count === 0) return;
        await tx`insert into mensaje (campania_id, turno_id, autor_tipo, contenido)
          values (${campaniaId}, ${t.id}, 'sistema', 'El DM se trabó. Reintentá tu última acción.')`;
      });
    }
    // Con el turno ya publicado: un resumen que falla no traba la mesa y se reintenta después del próximo.
    await resumirEscenas(llm, campaniaId).catch((e) => console.error("No se pudo resumir la escena", e));
    turnos++;
  }
}
