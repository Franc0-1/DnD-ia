import "server-only";
import { cambiarMunicion, municionEn, MUNICIONES, type Efectos, type Municion } from "@/modulos/reglas";
import { efectosDe, ErrorHerramienta, guardarEfectos, sacarDeInventario, type Contexto } from "./herramienta";

// La munición se gasta al tirar el ataque, y al terminar la pelea se recupera la mitad.

const MONTON = 20;

/** La que tiene: la que recibió jugando y la de su equipo; null si en su hoja no figura ninguna. */
async function cuanta(c: Contexto, pj: Record<string, unknown>, m: Municion) {
  const inv = await c.tx<{ objeto_id: string; nombre: string; cantidad: number }[]>`
    select i.objeto_id, i.cantidad, o.nombre from inventario i join objeto o on o.id = i.objeto_id
    where i.personaje_id = ${pj.id as string}`;
  // "Flechas" suelta en el inventario: vale su cantidad y no un montón.
  const suya = inv.find((x) => municionEn([x.nombre], m));
  const equipo = municionEn(pj.equipo as string[], m);
  if (!suya && !equipo) return null;
  return { inventario: suya ?? null, total: (suya?.cantidad ?? 0) + (equipo?.total ?? 0) };
}

/** Antes de pedir el ataque: si se le acabó, no puede tirar. */
export async function verMunicion(c: Contexto, pj: Record<string, unknown>, m: Municion) {
  const hay = await cuanta(c, pj, m);
  if (hay && hay.total < 1)
    throw new ErrorHerramienta(
      `A ${pj.nombre} no le quedan ${m.nombre}: que ataque con otra cosa. Las compra o las encuentra (dar_objeto).`,
    );
}

/** Tira una. A una hoja que nunca dijo cuántas lleva se le anotan 20. */
export async function gastarMunicion(c: Contexto, pj: Record<string, unknown>, m: Municion) {
  await verMunicion(c, pj, m);
  const hay = await cuanta(c, pj, m);
  let equipo = pj.equipo as string[];
  if (!hay) equipo = cambiarMunicion(equipo, m, MONTON - 1);
  else if (hay.inventario) {
    await sacarDeInventario(c.tx, pj.id as string, hay.inventario.objeto_id);
    // Que quede dicho que se le acabaron.
    if (hay.total === 1 && !municionEn(equipo, m)) equipo = cambiarMunicion(equipo, m, 0);
  } else equipo = cambiarMunicion(equipo, m, -1);
  if (equipo !== pj.equipo) await c.tx`update personaje set equipo = ${equipo} where id = ${pj.id as string}`;
  pj.equipo = equipo;
  const ef = { ...efectosDe(pj) };
  ef.tiradas = { ...ef.tiradas, [m.nombre]: (ef.tiradas?.[m.nombre] ?? 0) + 1 };
  await guardarEfectos(c, pj.id as string, ef);
  pj.efectos = ef;
}

/** Terminó la pelea: cada uno junta la mitad de lo que tiró. */
export async function recuperarMuniciones(c: Contexto) {
  const pjs = await c.tx<{ id: string; nombre: string; equipo: string[]; efectos: Efectos }[]>`
    select id, nombre, equipo, efectos from personaje
    where campania_id = ${c.campaniaId} and estado <> 'muerto' and efectos ? 'tiradas' for update`;
  for (const p of pjs) {
    let equipo = p.equipo;
    const junta: string[] = [];
    for (const [nombre, n] of Object.entries(p.efectos.tiradas!)) {
      const mitad = Math.floor(n / 2);
      const m = MUNICIONES.find((x) => x.nombre === nombre);
      if (!mitad || !m) continue;
      equipo = cambiarMunicion(equipo, m, mitad);
      junta.push(`${mitad} ${nombre}`);
    }
    if (!junta.length) continue;
    await c.tx`update personaje set equipo = ${equipo} where id = ${p.id}`;
    await c.tx`insert into evento (campania_id, tipo, actor, datos) values (${c.campaniaId}, 'equipo', ${p.id},
      ${c.tx.json({ texto: `${p.nombre} recupera ${junta.join(" y ")} después de la pelea` })})`;
  }
}
