import { db } from "@/modulos/db";
import type { Rng } from "@/modulos/reglas";
import { verCombate } from "./combate";
import { ejecutarHerramienta } from "./herramientas";
import { tirarPedida } from "./tiradas";

/**
 * Para las pruebas que no son de la iniciativa: ejecutarHerramienta, pero después de iniciar_combate cada jugador
 * tira la suya (sin dejar rastros de esas tiradas) y, si empieza un enemigo, juega. Suma al resultado el orden y
 * de quién es el turno.
 */
export async function ejecutarYEmpezar(
  campania: string,
  uso: Parameters<typeof ejecutarHerramienta>[1],
  rng: Rng,
): ReturnType<typeof ejecutarHerramienta> {
  const r = await ejecutarHerramienta(campania, uso, rng);
  if (uso.name !== "iniciar_combate" || r.is_error) return r;
  const jugadores = await db()`select p.perfil_id, c.codigo_sala from tirada t
    join personaje p on p.id = t.personaje_id join campania c on c.id = t.campania_id
    where t.campania_id = ${campania} and t.estado = 'pendiente' and t.tipo = 'iniciativa' order by p.created_at`;
  for (const j of jugadores) await tirarPedida(j.perfil_id, j.codigo_sala, rng, false, [], "iniciativa");
  await db()`delete from tirada where campania_id = ${campania} and tipo = 'iniciativa'`;
  await db()`delete from evento where campania_id = ${campania} and datos->'pedido'->>'tipo' = 'iniciativa'`;
  await db()`delete from mensaje where campania_id = ${campania} and contenido like 'Tiré iniciativa%'`;
  const co = (await verCombate(campania))!;
  const juega = co.participantes.find((p) => p.actual)!.enemigo
    ? await ejecutarHerramienta(campania, { ...uso, id: `${uso.id}_p`, name: "pasar_turno", input: {} }, rng)
    : null;
  return {
    ...r,
    content: JSON.stringify({
      ...JSON.parse(r.content as string),
      orden: co.participantes.map((p) => p.nombre),
      turno_de: co.turnoDe,
      ...(juega && JSON.parse(juega.content as string)),
    }),
  };
}
