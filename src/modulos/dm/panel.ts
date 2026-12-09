import "server-only";
import { db } from "@/modulos/db";
import { verHoja } from "@/modulos/personajes";
import { verCombate } from "./combate";
import { sugerirAcciones, type Sugerencia } from "./sugerencias";

const MENSAJES = 50;
const TIRADAS = 15;

export interface MensajeMesa {
  id: string;
  autor: "jugador" | "dm" | "sistema";
  /** Nombre del personaje que habla, si es un jugador. */
  nombre: string | null;
  contenido: string;
  turnoId: string | null;
  /** Mensaje del DM solo para este jugador. */
  secreto: boolean;
}

export interface Mesa {
  campaniaId: string;
  codigo: string;
  nombre: string;
  tienePersonaje: boolean;
  mision: { titulo: string; descripcion: string | null };
  escena: string | null;
  /** Del más viejo al más nuevo. */
  mensajes: MensajeMesa[];
  /** De la más nueva a la más vieja. */
  tiradas: { id: string; texto: string; exito: boolean | null }[];
  /** El DM está procesando un turno. */
  pensando: boolean;
  /** Sin los PV exactos de los enemigos: los jugadores ven solo "herido", "muy herido". */
  combate: {
    ronda: number;
    turnoDe: string;
    /** En orden de iniciativa. `pv` ("7/12") solo de los personajes. */
    participantes: { nombre: string; enemigo: boolean; pv: string | null; estado: string; actual: boolean }[];
  } | null;
  /** Ideas de qué hacer, desde la ficha del jugador. En combate, solo en su turno. */
  sugerencias: Sugerencia[];
}

type Datos = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- jsonb escrito por el propio servidor

/** Una línea del registro de tiradas, para principiantes: quién, qué, cuánto y si salió. */
export function describirEvento(
  tipo: string,
  actor: string | null,
  d: Datos,
): { texto: string; exito: boolean | null } | null {
  const r: Datos = d.resultado ?? {};
  switch (tipo) {
    case "tirada":
      return {
        texto: `${actor} tiró ${d.nombre}: ${d.total} (dado ${d.d20}, ${signo(d.bono)})`,
        exito: null,
      };
    case "pedir_tirada":
      return {
        texto: `${r.personaje} tiró ${r.tirada}: ${r.total} contra ${r.cd} (dado ${r.d20}, ${signo(r.bono)}) · ${r.exito ? "le salió" : "no le salió"}`,
        exito: r.exito,
      };
    case "aplicar_danio":
      return {
        texto: `${r.personaje} recibió ${r.danio} de daño ${r.tipo} · le quedan ${r.pv} de ${r.pvMax} PV${r.estado === "consciente" ? "" : `, ${r.estado}`}`,
        exito: null,
      };
    case "curar":
      return { texto: `${r.personaje} recuperó ${r.curado} PV · tiene ${r.pv} de ${r.pvMax}`, exito: null };
    case "tirar_dados":
      return { texto: `El DM tiró ${r.expresion} (${r.motivo}): ${r.total}`, exito: null };
    default:
      return null;
  }
}

const signo = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** Lo que ve un jugador en la mesa. null si no es miembro de la sala. */
export async function verMesa(perfilId: string, codigoSala: string): Promise<Mesa | null> {
  const sql = db();
  const [c] = await sql`select c.id, c.nombre, c.codigo_sala, s.biblia->>'premisa' as premisa,
      (select pj.id from personaje pj where pj.campania_id = c.id and pj.perfil_id = ${perfilId}
        and pj.estado <> 'muerto') as personaje_id
    from campania c
    join miembro m on m.campania_id = c.id and m.perfil_id = ${perfilId}
    left join campania_secreto s on s.campania_id = c.id
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null`;
  if (!c) return null;

  const [mision] = await sql`select titulo, descripcion from mision
    where campania_id = ${c.id} and tipo = 'principal' and estado = 'activa' order by created_at desc limit 1`;
  const [escena] = await sql`select e.titulo from escena e join sesion s on s.id = e.sesion_id
    where s.campania_id = ${c.id} order by s.numero desc, e.orden desc limit 1`;
  // Los secretos de otros no salen de la base: la misma regla que la policy mensaje_ver.
  const mensajes = await sql`select m.id, m.autor_tipo, pj.nombre, m.contenido, m.turno_id,
      m.destinatario_id is not null as secreto
    from mensaje m left join personaje pj on pj.id = m.personaje_id
    where m.campania_id = ${c.id}
      and (m.destinatario_id is null or m.destinatario_id = ${c.personaje_id ?? null})
    order by m.created_at desc limit ${MENSAJES}`;
  const eventos = await sql`select e.id, e.tipo, pj.nombre as actor, e.datos from evento e
    left join personaje pj on pj.id::text = e.actor
    where e.campania_id = ${c.id}
      and e.tipo in ('tirada', 'pedir_tirada', 'aplicar_danio', 'curar', 'tirar_dados')
    order by e.created_at desc limit ${TIRADAS}`;
  const [turno] = await sql`select 1 from turno where campania_id = ${c.id} and estado = 'en_curso'`;
  const combate = await verCombate(c.id);
  const hoja = c.personaje_id ? await verHoja(perfilId, codigoSala) : null;
  const objetos = hoja
    ? await sql`select o.nombre, o.tipo from inventario i join objeto o on o.id = i.objeto_id
        where i.personaje_id = ${hoja.id} order by i.equipado desc, o.nombre`
    : [];

  return {
    campaniaId: c.id,
    codigo: c.codigo_sala,
    nombre: c.nombre,
    tienePersonaje: c.personaje_id !== null,
    mision: mision
      ? { titulo: mision.titulo, descripcion: mision.descripcion }
      : { titulo: "La aventura está por empezar", descripcion: c.premisa },
    escena: escena?.titulo ?? null,
    mensajes: mensajes.reverse().map((m) => ({
      id: m.id,
      autor: m.autor_tipo,
      nombre: m.nombre,
      contenido: m.contenido,
      turnoId: m.turno_id,
      secreto: m.secreto,
    })),
    tiradas: eventos.flatMap((e) => {
      const d = describirEvento(e.tipo, e.actor, e.datos);
      return d ? [{ id: e.id, ...d }] : [];
    }),
    pensando: Boolean(turno),
    combate: combate && {
      ronda: combate.ronda,
      turnoDe: combate.turnoDe,
      participantes: combate.participantes.map(({ pv, pvMax, ...p }) => ({
        ...p,
        pv: p.enemigo ? null : `${pv}/${pvMax}`,
      })),
    },
    sugerencias: hoja
      ? sugerirAcciones(
          {
            nombre: hoja.nombre,
            clase: hoja.clase,
            pv: hoja.pvActual,
            pvMax: hoja.pvMax,
            estado: hoja.estado,
            ficha: hoja.ficha,
            objetos: objetos.map((o) => ({ nombre: o.nombre, tipo: o.tipo })),
          },
          combate,
        )
      : [],
  };
}
