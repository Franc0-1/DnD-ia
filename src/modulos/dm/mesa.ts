import "server-only";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import type { Llm } from "@/modulos/ia";
import { rngDelSistema, type Rng } from "@/modulos/reglas";
import { resumirEscenas } from "./contexto";
import { correrTurno } from "./turno";

const MAX_MENSAJE = 2000;

/**
 * Deja el mensaje de un jugador en la mesa, sin procesar (turno_id null). Habla su personaje.
 * Devuelve la campaña, para llamar a procesarMesa después.
 */
export async function enviarMensaje(perfilId: string, codigoSala: string, texto: string): Promise<string> {
  const contenido = texto.trim();
  if (!contenido || contenido.length > MAX_MENSAJE) {
    throw new ErrorSala(`El mensaje tiene que tener entre 1 y ${MAX_MENSAJE} caracteres.`);
  }
  const [p] = await db()`select p.id, p.campania_id from personaje p
    join campania c on c.id = p.campania_id
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null and c.estado = 'activa'
      and p.perfil_id = ${perfilId} and p.estado <> 'muerto'`;
  if (!p) throw new ErrorSala("Para hablarle al DM necesitás un personaje en esta sala.");
  await db()`insert into mensaje (campania_id, autor_tipo, personaje_id, contenido)
    values (${p.campania_id}, 'jugador', ${p.id}, ${contenido})`;
  return p.campania_id;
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
    const [pendiente] = await sql`select 1 from mensaje
      where campania_id = ${campaniaId} and turno_id is null and autor_tipo = 'jugador' limit 1`;
    if (!pendiente) return turnos;
    const [t] = await sql`insert into turno (campania_id) values (${campaniaId})
      on conflict (campania_id) where estado = 'en_curso' do nothing returning id`;
    if (!t) return turnos; // Otro proceso tiene el turno; al terminar vuelve a mirar los pendientes.

    await new Promise((r) => setTimeout(r, o.ventanaMs ?? 3000));
    const mensajes = await sql<{ nombre: string; contenido: string }[]>`
      with tomados as (
        update mensaje set turno_id = ${t.id}
        where campania_id = ${campaniaId} and turno_id is null and autor_tipo = 'jugador'
        returning personaje_id, contenido, created_at
      )
      select p.nombre, tomados.contenido from tomados join personaje p on p.id = tomados.personaje_id
      order by tomados.created_at`;
    const pedido = mensajes.map((m) => `${m.nombre}: ${m.contenido}`).join("\n");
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
