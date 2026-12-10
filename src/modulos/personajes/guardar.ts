import { db } from "@/modulos/db";
import type { Borrador } from "./importar";
import { ErrorImportacion } from "./pdf";

/**
 * Guarda el personaje del jugador en la sala. Si ya tenía uno vivo ahí, lo reemplaza (mismo id).
 * shortcut: reemplazar pisa PV e inspiración; cuando haya partidas (1c), no dejarlo durante una sesión.
 */
export async function guardarPersonaje(
  perfilId: string,
  codigoSala: string,
  b: Borrador,
  origen: "pdf" | "ia" = "pdf",
): Promise<void> {
  const sql = db();
  const [c] = await sql`select c.id from campania c
    join miembro m on m.campania_id = c.id and m.perfil_id = ${perfilId}
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null`;
  if (!c) throw new ErrorImportacion("No sos parte de esa sala.");

  const ficha = {
    nombre: b.nombre,
    raza: b.raza,
    clase: b.clase,
    nivel: b.nivel,
    xp: b.xp,
    trasfondo: b.trasfondo || null,
    alineamiento: b.alineamiento || null,
    ...b.atributos,
    pv_max: b.pvMax,
    pv_actual: b.pvActual,
    pv_temp: b.pvTemp,
    ca: b.ca,
    velocidad: b.velocidad,
    competencias: b.competencias,
    rasgos: sql.json(b.rasgos),
    equipo: b.equipo,
    ataques: b.ataques,
    conjuros: b.conjuros,
    mo_cobre: b.monedas.cobre,
    mo_plata: b.monedas.plata,
    mo_electro: b.monedas.electro,
    mo_oro: b.monedas.oro,
    mo_platino: b.monedas.platino,
    historia: b.historia || null,
    inspiracion: b.inspiracion,
    estado: b.pvActual > 0 ? "consciente" : "inconsciente",
    exitos_muerte: 0,
    fallos_muerte: 0,
    dados_golpe_usados: 0,
  };
  await sql`insert into personaje ${sql({ ...ficha, campania_id: c.id, perfil_id: perfilId, origen })}
    on conflict (campania_id, perfil_id) where estado <> 'muerto'
    do update set ${sql({ ...ficha, origen })}, version = personaje.version + 1`;
}
