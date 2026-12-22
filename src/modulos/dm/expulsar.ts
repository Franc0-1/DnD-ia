import "server-only";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import { quitarDelOrden, rngDelSistema } from "@/modulos/reglas";
import { cargar, empezarPelea } from "./combate";
import { cerrarVotacion, votacionAbierta } from "./votaciones";

/**
 * Quien creó la sala saca a un jugador: se va de la sala y su personaje se borra con todo lo suyo.
 * Para que la mesa no se trabe, sale del orden del combate (si era su turno, pasa al siguiente) y, si la
 * votación abierta solo lo esperaba a él, se cierra. Devuelve si hay que despertar al DM.
 */
export async function expulsarJugador(duenioId: string, codigoSala: string, perfilId: string) {
  return db().begin(async (tx) => {
    // El candado ordena dos expulsiones a la vez y las frena mientras alguien vota.
    const [c] = await tx`select id from campania
      where codigo_sala = ${codigoSala} and duenio_id = ${duenioId} and deleted_at is null for update`;
    if (!c) throw new ErrorSala("Solo quien creó la sala puede sacar jugadores.");
    if (perfilId === duenioId) throw new ErrorSala("No podés sacarte a vos.");
    const [m] = await tx`select p.nombre from miembro m join perfil p on p.id = m.perfil_id
      where m.campania_id = ${c.id} and m.perfil_id = ${perfilId}`;
    if (!m) throw new ErrorSala("Esa persona ya no está en la sala.");
    const personajes = await tx<{ id: string; nombre: string }[]>`select id, nombre from personaje
      where campania_id = ${c.id} and perfil_id = ${perfilId}`;
    const ids = personajes.map((p) => p.id);

    const [co] = await tx<{ id: string; orden: string[]; turno_idx: number; ronda: number }[]>`
      select id, orden, turno_idx, ronda from combate where campania_id = ${c.id} and estado = 'activo' for update`;
    if (co && ids.length) {
      const fuera = await tx<{ id: string }[]>`select id from participante
        where combate_id = ${co.id} and personaje_id = any(${ids}::uuid[])`;
      const [otros] = await tx<{ quedan: number }[]>`select count(*)::int as quedan from participante
        where combate_id = ${co.id} and personaje_id is not null and not (personaje_id = any(${ids}::uuid[]))`;
      if (fuera.length && !otros!.quedan) {
        // Sin personajes no hay pelea: los enemigos no juegan solos.
        await tx`update combate set estado = 'terminado', updated_at = now() where id = ${co.id}`;
      } else if (fuera.length) {
        let o = { ids: co.orden, indice: co.turno_idx, ronda: co.ronda };
        for (const f of fuera) o = quitarDelOrden(o, f.id);
        await tx`update combate set orden = ${o.ids}::uuid[], turno_idx = ${o.indice}, ronda = ${o.ronda},
          version = version + 1, updated_at = now() where id = ${co.id}`;
      }
    }
    const [faltaba] = await tx`select 1 from participante
      where combate_id = ${co?.id ?? null} and personaje_id = any(${ids}::uuid[]) and iniciativa is null`;
    // Una misión personal sin su personaje pasaría a ser del grupo.
    if (ids.length) await tx`delete from mision where personaje_id = any(${ids}::uuid[])`;
    await tx`delete from personaje where id = any(${ids}::uuid[])`;
    // Solo faltaba su iniciativa: la pelea empieza con los que quedan.
    const pelea = faltaba && (await cargar(tx, c.id, true));
    if (pelea && !pelea.faltanIniciativa)
      await empezarPelea({ tx, campaniaId: c.id, rng: rngDelSistema }, pelea);
    await tx`delete from miembro where campania_id = ${c.id} and perfil_id = ${perfilId}`;
    if (!ids.length) return { campaniaId: c.id as string, despertarDm: false };

    // Sin turno: el DM lo lee en su próximo turno y deja de contar con el personaje.
    const quien = personajes.map((p) => p.nombre).join(" y ");
    await tx`insert into mensaje (campania_id, autor_tipo, contenido)
      values (${c.id}, 'sistema', ${`${quien} (${m.nombre}) dejó la partida: quien creó la sala lo sacó.`})`;
    const v = await votacionAbierta(tx, c.id);
    if (v && v.faltan.length === 0) await cerrarVotacion(tx, c.id, true);
    return { campaniaId: c.id as string, despertarDm: true };
  });
}
