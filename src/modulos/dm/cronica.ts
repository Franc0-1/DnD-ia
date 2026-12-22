import "server-only";
import { db } from "@/modulos/db";
import { textoClases } from "@/modulos/reglas";

export interface Cronica {
  nombre: string;
  codigo: string;
  /** Las sesiones, de la primera a la actual, con sus escenas. La escena en curso todavía no tiene resumen. */
  sesiones: {
    numero: number;
    iniciada: string;
    resumen: string | null;
    escenas: { titulo: string; resumen: string | null }[];
  }[];
  /** Misiones del grupo y las personales de este jugador, con cómo terminaron. */
  misiones: { titulo: string; descripcion: string | null; estado: string; personal: boolean }[];
  /** `clases`: con el nivel de cada una, "guerrero 3 / mago 2". */
  personajes: { nombre: string; clases: string; estado: string }[];
  pnj: { nombre: string; actitud: string; vivo: boolean }[];
}

/**
 * La crónica de la campaña para un miembro: lo que pasó sesión por sesión. null si no es de la sala.
 * Los resúmenes no incluyen los turnos secretos (resumirEscenas los deja afuera).
 */
export async function verCronica(perfilId: string, codigoSala: string): Promise<Cronica | null> {
  const sql = db();
  const [c] = await sql`select c.id, c.nombre, c.codigo_sala,
      (select pj.id from personaje pj where pj.campania_id = c.id and pj.perfil_id = ${perfilId}
        order by pj.created_at desc limit 1) as personaje_id
    from campania c join miembro m on m.campania_id = c.id and m.perfil_id = ${perfilId}
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null`;
  if (!c) return null;
  const escenas = await sql`select s.numero, s.iniciada_en, s.resumen as resumen_sesion, e.titulo, e.resumen
    from sesion s left join escena e on e.sesion_id = s.id
    where s.campania_id = ${c.id} order by s.numero, e.orden`;
  const sesiones: Cronica["sesiones"] = [];
  for (const f of escenas) {
    if (sesiones.at(-1)?.numero !== f.numero)
      sesiones.push({
        numero: f.numero,
        iniciada: f.iniciada_en.toISOString(),
        resumen: f.resumen_sesion,
        escenas: [],
      });
    if (f.titulo) sesiones.at(-1)!.escenas.push({ titulo: f.titulo, resumen: f.resumen });
  }
  const misiones = await sql`select titulo, descripcion, estado, tipo = 'personal' as personal from mision
    where campania_id = ${c.id} and (tipo <> 'personal' or personaje_id = ${c.personaje_id ?? null})
    order by created_at`;
  const personajes = await sql`select nombre, clase, nivel, otras_clases, estado from personaje
    where campania_id = ${c.id} order by created_at`;
  const pnj =
    await sql`select nombre, actitud, vivo from pnj where campania_id = ${c.id} order by created_at`;
  return {
    nombre: c.nombre,
    codigo: c.codigo_sala,
    sesiones,
    misiones: misiones.map((m) => ({
      titulo: m.titulo,
      descripcion: m.descripcion,
      estado: m.estado,
      personal: m.personal,
    })),
    personajes: personajes.map((p) => ({
      nombre: p.nombre,
      clases: textoClases(p as never),
      estado: p.estado,
    })),
    pnj: pnj.map((n) => ({ nombre: n.nombre, actitud: n.actitud, vivo: n.vivo })),
  };
}
