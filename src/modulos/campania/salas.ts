import { db } from "@/modulos/db";
import { textoClases, type OtraClase } from "@/modulos/reglas";
import { generarCodigo } from "./codigo";

/** `clase` es la primera (la del retrato); `clases`, todas con su nivel: "guerrero 3 / mago 2". */
interface PersonajeDeSala {
  nombre: string;
  clase: string;
  clases: string;
  /** El id de su foto; null: el dibujo de su clase. */
  foto: string | null;
}

const personajeDe = (f: Record<string, unknown>): PersonajeDeSala | null =>
  f.pj_nombre
    ? {
        nombre: f.pj_nombre as string,
        clase: f.pj_clase as string,
        foto: f.pj_foto as string | null,
        clases: textoClases({
          clase: f.pj_clase as string,
          nivel: f.pj_nivel as number,
          otras_clases: f.pj_otras as OtraClase[],
        }),
      }
    : null;

export interface Sala {
  id: string;
  nombre: string;
  codigo: string;
  modoMuerte: "suave" | "reglas";
  /** Cerrada a gente nueva: los que ya son miembros siguen entrando. */
  cerrada: boolean;
  miembros: {
    id: string;
    nombre: string;
    rol: "duenio" | "jugador";
    personaje: PersonajeDeSala | null;
  }[];
}

export class ErrorSala extends Error {
  override name = "ErrorSala";
}

/** Crea o renombra el perfil del jugador (id = auth.users.id). */
export async function guardarPerfil(id: string, nombre: string) {
  await db()`insert into perfil (id, nombre) values (${id}, ${nombre})
    on conflict (id) do update set nombre = excluded.nombre`;
}

/** Crea la campaña con su código y deja al creador como dueño. Devuelve el código. */
export async function crearSala(a: { perfilId: string; nombre: string; modoMuerte: "suave" | "reglas" }) {
  // Un código repetido es muy raro (~10⁹ combinaciones); si pasa, se prueba con otro.
  for (let intento = 0; intento < 5; intento++) {
    const codigo = generarCodigo();
    const semilla = crypto.getRandomValues(new Uint32Array(1))[0]!;
    try {
      await db().begin(async (tx) => {
        const [c] = await tx`insert into campania (duenio_id, nombre, codigo_sala, semilla, modo_muerte)
          values (${a.perfilId}, ${a.nombre}, ${codigo}, ${semilla}, ${a.modoMuerte}) returning id`;
        await tx`insert into miembro (campania_id, perfil_id, rol) values (${c!.id}, ${a.perfilId}, 'duenio')`;
      });
      return codigo;
    } catch (e) {
      if (!(e instanceof Error && "constraint_name" in e && e.constraint_name === "campania_codigo_sala_key"))
        throw e;
    }
  }
  throw new Error("No se pudo generar un código de sala libre.");
}

/** Suma al jugador a la sala (si ya estaba, no pasa nada). */
export async function unirseASala(perfilId: string, codigo: string) {
  const [c] = await db()`select id, cerrada and not exists (select 1 from miembro
      where campania_id = campania.id and perfil_id = ${perfilId}) as cerrada from campania
    where codigo_sala = ${codigo} and deleted_at is null and estado <> 'terminada'`;
  if (!c) throw new ErrorSala("No hay ninguna sala abierta con ese código.");
  if (c.cerrada)
    throw new ErrorSala("La sala está cerrada a gente nueva: pedile a quien la creó que la abra.");
  await db()`insert into miembro (campania_id, perfil_id) values (${c.id}, ${perfilId})
    on conflict do nothing`;
}

/** La sala con sus miembros, o null si no existe o el jugador no es miembro. */
export async function verSala(perfilId: string, codigo: string): Promise<Sala | null> {
  const filas = await db()`
    select c.id, c.nombre, c.codigo_sala, c.modo_muerte, c.cerrada, p.id as perfil_id, p.nombre as perfil_nombre, m.rol,
      pj.nombre as pj_nombre, pj.foto as pj_foto, pj.clase as pj_clase, pj.nivel as pj_nivel, pj.otras_clases as pj_otras
    from campania c
    join miembro m on m.campania_id = c.id
    join perfil p on p.id = m.perfil_id
    left join personaje pj on pj.campania_id = c.id and pj.perfil_id = p.id and pj.estado <> 'muerto'
    where c.codigo_sala = ${codigo} and c.deleted_at is null
      and exists (select 1 from miembro yo where yo.campania_id = c.id and yo.perfil_id = ${perfilId})
    order by m.created_at`;
  const primera = filas[0];
  if (!primera) return null;
  return {
    id: primera.id,
    nombre: primera.nombre,
    codigo: primera.codigo_sala,
    modoMuerte: primera.modo_muerte,
    cerrada: primera.cerrada,
    miembros: filas.map((f) => ({
      id: f.perfil_id,
      nombre: f.perfil_nombre,
      rol: f.rol,
      personaje: personajeDe(f),
    })),
  };
}

export interface CampaniaGuardada {
  nombre: string;
  codigo: string;
  duenio: boolean;
  jugadores: number;
  personaje: PersonajeDeSala | null;
  /** Lo último que pasó en la mesa (o cuando se creó). */
  actividad: Date;
  /** Archivada por quien la creó: no se juega hasta que la reactive. */
  archivada: boolean;
}

/** Las campañas de las que el jugador es miembro, la más jugada hace menos primero. */
export async function misCampanias(perfilId: string): Promise<CampaniaGuardada[]> {
  const filas = await db()`
    select c.nombre, c.codigo_sala, c.estado, m.rol, pj.nombre as pj_nombre, pj.foto as pj_foto, pj.clase as pj_clase, pj.nivel as pj_nivel, pj.otras_clases as pj_otras,
      (select count(*) from miembro x where x.campania_id = c.id)::int as jugadores,
      greatest(c.created_at, (select max(created_at) from mensaje where campania_id = c.id)) as actividad
    from campania c
    join miembro m on m.campania_id = c.id and m.perfil_id = ${perfilId}
    left join personaje pj on pj.campania_id = c.id and pj.perfil_id = ${perfilId} and pj.estado <> 'muerto'
    where c.deleted_at is null
    order by actividad desc`;
  return filas.map((f) => ({
    nombre: f.nombre,
    codigo: f.codigo_sala,
    duenio: f.rol === "duenio",
    jugadores: f.jugadores,
    personaje: personajeDe(f),
    actividad: f.actividad,
    archivada: f.estado !== "activa",
  }));
}

/**
 * Quien creó la campaña la archiva (sale de la lista y no se juega), la reactiva o la borra.
 * Borrar es lógico (deleted_at): desaparece para todos, pero los datos siguen en la base por si fue sin querer.
 */
export async function gestionarCampania(
  perfilId: string,
  codigoSala: string,
  accion: "archivar" | "reactivar" | "borrar" | "cerrar" | "abrir",
) {
  const cambio =
    accion === "borrar"
      ? { deleted_at: new Date() }
      : accion === "cerrar" || accion === "abrir"
        ? { cerrada: accion === "cerrar" }
        : { estado: accion === "archivar" ? "pausada" : "activa" };
  const r = await db()`update campania set ${db()({ ...cambio, updated_at: new Date() })}
    where codigo_sala = ${codigoSala} and duenio_id = ${perfilId} and deleted_at is null`;
  if (r.count === 0) throw new ErrorSala("Solo quien creó la campaña puede cambiarla.");
}
