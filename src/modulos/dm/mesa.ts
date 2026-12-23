import "server-only";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import type { Llm } from "@/modulos/ia";
import { MINUTOS_SIN_JUGAR, PREFIJO_REACCION, turnoDeOtro, ultimaJugada } from "@/modulos/personajes";
import { rngDelSistema, type Rng } from "@/modulos/reglas";
import { resumirEscenas } from "./contexto";
import { abrirSesionSiVolvieron, asegurarEscena } from "./sesiones";
import { tirarPedida } from "./tiradas";
import { correrTurno } from "./turno";

const MAX_MENSAJE = 2000;

/**
 * Deja el mensaje de un jugador en la mesa, sin procesar (turno_id null). Habla su personaje.
 * Devuelve la campaña, para llamar a procesarMesa después.
 * `secreto`: solo lo ven su jugador y el DM (destinatario = su propio personaje).
 * En combate habla solo quien tiene el turno; `reaccion`: se mete con su reacción, si la tiene.
 */
export async function enviarMensaje(
  perfilId: string,
  codigoSala: string,
  texto: string,
  secreto = false,
  reaccion = false,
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
  const otro = await turnoDeOtro(p.campania_id, p.id);
  if (otro && !(reaccion && otro.reaccion))
    throw new ErrorSala(
      `Es el turno de ${otro.de}: esperá el tuyo.${reaccion ? " No tenés una reacción para usar ahora." : ""}`,
    );
  await db()`insert into mensaje (campania_id, autor_tipo, personaje_id, destinatario_id, contenido)
    values (${p.campania_id}, 'jugador', ${p.id}, ${secreto ? p.id : null}, ${(otro ? PREFIJO_REACCION : "") + contenido})`;
  return p.campania_id;
}

/**
 * Para que un ausente no trabe la pelea: si hace rato que no pasa nada, cualquiera del grupo le pide al DM que
 * pase el turno de quien lo tiene; si lo que falta es su iniciativa, su salvación de muerte o la que le saca una parálisis, el
 * servidor la tira por él, y si es su reacción, la deja pasar. Devuelve la campaña, para correr el DM.
 */
export async function saltearTurno(
  perfilId: string,
  codigoSala: string,
  rng: Rng = rngDelSistema,
): Promise<string> {
  const { campania, tipo, faltan } = await db().begin(async (tx) => {
    // El candado sobre el combate: si dos lo piden a la vez, el segundo ve el aviso del primero.
    const [t] = await tx`select co.campania_id, tp.nombre, tp.perfil_id,
        exists (select 1 from participante where combate_id = co.id and iniciativa is null) as sin_orden,
        exists (select 1 from tirada where personaje_id = tp.id and estado = 'pendiente' and tipo = 'muerte') as muerte,
        (select case when bool_or(datos ? 'traba') then count(*)::int else 0 end from tirada
          where personaje_id = tp.id and estado in ('pendiente', 'espera')) as trabado,
        (select coalesce(jsonb_agg(jsonb_build_object('nombre', f.nombre, 'perfil', f.perfil_id)), '[]')
          from tirada i join personaje f on f.id = i.personaje_id
          where i.campania_id = co.campania_id and i.estado = 'pendiente' and (i.tipo = 'iniciativa'
            or (i.tipo = 'reaccion' and (i.datos->'golpe'->>'cayo')::boolean))) as faltan,
        ${ultimaJugada(tx)}
          > now() - make_interval(mins => ${MINUTOS_SIN_JUGAR}) as reciente,
        exists (select 1 from turno where campania_id = co.campania_id and estado = 'en_curso') as pensando
      from combate co
      join campania c on c.id = co.campania_id and c.deleted_at is null and c.estado = 'activa'
      join personaje p on p.campania_id = c.id and p.perfil_id = ${perfilId} and p.estado <> 'muerto'
      join participante a on a.id = co.orden[co.turno_idx + 1]
      left join personaje tp on tp.id = a.personaje_id
      where c.codigo_sala = ${codigoSala} and co.estado = 'activo' for update of co`;
    const faltan = (t?.faltan ?? []) as { nombre: string; perfil: string }[];
    if (!t || !(faltan.length || (!t.sin_orden && t.nombre)))
      throw new ErrorSala("No hay ningún turno para saltear.");
    const nombre = faltan.length ? faltan.map((f) => f.nombre).join(" y ") : t.nombre;
    if (t.reciente || t.pensando)
      throw new ErrorSala(
        `Todavía no: se puede saltear a ${nombre} cuando pasen ${MINUTOS_SIN_JUGAR} minutos sin que haga nada.`,
      );
    const campania = t.campania_id as string;
    if (t.sin_orden) return { campania, tipo: "iniciativa" as const, faltan };
    // Cayó y no contesta si reacciona: deja pasar el golpe.
    if (faltan.length) return { campania, tipo: "reaccion" as const, faltan };
    if (t.muerte) return { campania, tipo: "muerte" as const, faltan: [{ nombre, perfil: t.perfil_id }] };
    // Paralizado: su turno es la salvación para que se le pase. Se tiran todas las suyas, en orden.
    if (t.trabado)
      return {
        campania,
        tipo: undefined,
        faltan: Array.from({ length: t.trabado }, () => ({ nombre, perfil: t.perfil_id })),
      };
    await tx`insert into mensaje (campania_id, autor_tipo, contenido) values (${campania}, 'sistema',
      ${`${nombre} no contesta: el grupo pide saltear su turno. Esta ronda se queda en guardia.`})`;
    return { campania, tipo: undefined, faltan: [] };
  });
  for (const f of faltan)
    await tirarPedida(f.perfil, codigoSala, rng, false, [], tipo).catch((e) => {
      // Justo la tiró él.
      if (!(e instanceof ErrorSala)) throw e;
    });
  return campania;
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
    // Sin procesar: lo que dicen los jugadores y los avisos para el DM (el resultado de una votación). Los dados que
    // tiraron por las suyas no piden un turno: van con el próximo.
    const [pendiente] = await sql`select 1 from mensaje
      where campania_id = ${campaniaId} and turno_id is null and autor_tipo <> 'dm' and not suelto limit 1`;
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
    const mensajes = await sql<
      { nombre: string; contenido: string; secreto: boolean; personaje_id: string | null }[]
    >`
      with primero as (
        select destinatario_id from mensaje
        where campania_id = ${campaniaId} and turno_id is null and autor_tipo <> 'dm' and not suelto
        order by created_at limit 1
      ), tomados as (
        -- Los públicos van juntos; los secretos de cada jugador, en su propio turno privado.
        update mensaje set turno_id = ${t.id}
        where campania_id = ${campaniaId} and turno_id is null and autor_tipo <> 'dm'
          and destinatario_id is not distinct from (select destinatario_id from primero)
        returning personaje_id, contenido, created_at, destinatario_id
      )
      select coalesce(p.nombre, 'Mesa') as nombre, tomados.contenido, tomados.personaje_id,
        tomados.destinatario_id is not null as secreto
      from tomados left join personaje p on p.id = tomados.personaje_id
      order by tomados.created_at`;
    // Mandado en su turno, pero le llega al DM cuando ya le toca a otro: se marca para que no lo resuelva.
    const tarde = new Set<string>();
    for (const id of new Set(mensajes.map((m) => m.personaje_id)))
      if (id && (await turnoDeOtro(campaniaId, id))) tarde.add(id);
    const pedido = mensajes
      .map((m) => {
        const aparte =
          m.personaje_id && tarde.has(m.personaje_id) && !/^(Tiré |Con mi reacción: )/.test(m.contenido)
            ? " (fuera de su turno: no lo resuelvas)"
            : "";
        // En una sola línea: con un salto, un jugador podría hacerse pasar por otro o por una tirada.
        const texto = m.contenido.replace(/\s*[\r\n\u2028\u2029]+\s*/g, " / ");
        return `${m.nombre}${m.secreto ? " (en secreto, solo a vos)" : ""}${aparte}: ${texto}`;
      })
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
