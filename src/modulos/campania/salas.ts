import { db } from "@/modulos/db";
import { generarCodigo } from "./codigo";

export interface Sala {
  id: string;
  nombre: string;
  codigo: string;
  modoMuerte: "suave" | "reglas";
  miembros: {
    id: string;
    nombre: string;
    rol: "duenio" | "jugador";
    personaje: { nombre: string; clase: string; nivel: number } | null;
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
  const [c] = await db()`select id from campania
    where codigo_sala = ${codigo} and deleted_at is null and estado <> 'terminada'`;
  if (!c) throw new ErrorSala("No hay ninguna sala abierta con ese código.");
  await db()`insert into miembro (campania_id, perfil_id) values (${c.id}, ${perfilId})
    on conflict do nothing`;
}

/** La sala con sus miembros, o null si no existe o el jugador no es miembro. */
export async function verSala(perfilId: string, codigo: string): Promise<Sala | null> {
  const filas = await db()`
    select c.id, c.nombre, c.codigo_sala, c.modo_muerte, p.id as perfil_id, p.nombre as perfil_nombre, m.rol,
      pj.nombre as pj_nombre, pj.clase as pj_clase, pj.nivel as pj_nivel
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
    miembros: filas.map((f) => ({
      id: f.perfil_id,
      nombre: f.perfil_nombre,
      rol: f.rol,
      personaje: f.pj_nombre ? { nombre: f.pj_nombre, clase: f.pj_clase, nivel: f.pj_nivel } : null,
    })),
  };
}
