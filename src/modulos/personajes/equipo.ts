import "server-only";
import type { TransactionSql } from "postgres";
import { db } from "@/modulos/db";
import {
  armaduraEn,
  ATRIBUTOS,
  caDe,
  deducirPuesto,
  esEscudo,
  MAX_SINTONIAS,
  puestoAjeno,
  puestosPosibles,
  type Atributo,
  type ConEquipo,
  type Puesto,
} from "@/modulos/reglas";
import { ErrorImportacion } from "./pdf";
import { exigirTurno } from "./turno";

// La armadura y el escudo que lleva puestos, y la CA que le dan. `personaje.ca` es siempre sin los objetos mágicos
// que suman por otro lado (la función magia() de la base).

/** Lo que hace falta de la fila para la CA, con los atributos que fijan sus objetos mágicos. */
async function leer(tx: TransactionSql, id: string) {
  const [p] = await tx`select p.*, magia(p.id) as magia,
      array(select o.nombre from inventario i join objeto o on o.id = i.objeto_id
        where i.personaje_id = p.id order by o.nombre) as objetos
    from personaje p where p.id = ${id} for update of p`;
  const atributos = Object.fromEntries(
    ATRIBUTOS.map((a) => [a, Math.max(p![a], p!.magia[a] ?? 0)]),
  ) as Record<Atributo, number>;
  return {
    fila: p!,
    quien: { ...(p as unknown as ConEquipo), atributos },
    cosas: [...p!.equipo, ...p!.objetos] as string[],
  };
}

/** Deja anotado lo que lleva puesto un personaje de antes, deducido de su CA. Va antes de cambiarle algo. */
export async function anotarPuesto(tx: TransactionSql, id: string) {
  const { fila, quien, cosas } = await leer(tx, id);
  const puesto = fila.puesto ? null : deducirPuesto(quien, cosas, fila.ca);
  if (puesto) await tx`update personaje set puesto = ${tx.json(puesto as never)} where id = ${id}`;
}

/**
 * Vuelve a calcular la CA con lo que lleva puesto (lo que ya no tiene, se lo saca). Si no se sabe qué lleva puesto,
 * no la toca: la elige el jugador en su ficha. Devuelve la CA que queda.
 */
export async function ajustarCa(tx: TransactionSql, id: string, nuevo?: Puesto): Promise<number> {
  const { fila, quien, cosas } = await leer(tx, id);
  const antes = nuevo ?? (fila.puesto as Puesto | null);
  if (!antes) return fila.ca;
  const puesto: Puesto = {
    armadura: antes.armadura && cosas.includes(antes.armadura) ? antes.armadura : null,
    escudo: antes.escudo && cosas.includes(antes.escudo) ? antes.escudo : null,
  };
  const ca = caDe(quien, puesto);
  await tx`update personaje set ca = ${ca}, puesto = ${tx.json(puesto as never)}, version = version + 1
    where id = ${id}`;
  return ca;
}

/** Se pone o se saca armadura y escudo. Tiene que llevarlos encima. Lo usan el jugador (su ficha) y el DM. */
export async function ponerse(tx: TransactionSql, id: string, nuevo: Puesto) {
  await anotarPuesto(tx, id);
  const { fila, quien, cosas } = await leer(tx, id);
  const antes = fila.puesto as Puesto | null;
  // Una hoja vieja que no decía qué armadura era: el jugador la nombra y queda en su equipo, con la CA que ya tenía.
  if (
    !antes &&
    puestosPosibles(quien, fila.ca).some((x) => x.armadura === nuevo.armadura && x.escudo === nuevo.escudo)
  ) {
    const suyo = [nuevo.armadura, nuevo.escudo].filter((x): x is string => !!x && !cosas.includes(x));
    await tx`update personaje set equipo = equipo || ${suyo} where id = ${id}`;
    cosas.push(...suyo);
  }
  if (nuevo.armadura && !(cosas.includes(nuevo.armadura) && armaduraEn(nuevo.armadura)))
    throw new ErrorImportacion(`${fila.nombre} no lleva "${nuevo.armadura}", o no es una armadura.`);
  if (nuevo.escudo && !(cosas.includes(nuevo.escudo) && esEscudo(nuevo.escudo)))
    throw new ErrorImportacion(`${fila.nombre} no lleva "${nuevo.escudo}", o no es un escudo.`);
  const [co] = await tx`select 1 from combate where campania_id = ${fila.campania_id} and estado = 'activo'`;
  if (co && antes && antes.armadura !== nuevo.armadura)
    throw new ErrorImportacion(
      "En pleno combate no hay tiempo de cambiarse la armadura: esperá a que termine.",
    );
  const ca = await ajustarCa(tx, id, nuevo);
  const cambios = [
    antes?.armadura !== nuevo.armadura &&
      (nuevo.armadura ? `se pone ${nuevo.armadura}` : antes?.armadura && `se saca ${antes.armadura}`),
    antes?.escudo !== nuevo.escudo &&
      (nuevo.escudo ? `toma ${nuevo.escudo}` : antes?.escudo && `guarda ${antes.escudo}`),
  ].filter(Boolean);
  if (cambios.length)
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${fila.campania_id}, 'equipo', ${id},
      ${tx.json({ texto: `${fila.nombre} ${cambios.join(" y ")}: CA ${ca + fila.magia.ca}` })})`;
  return { ca: ca + (fila.magia.ca as number), sinSaber: puestoAjeno(quien, nuevo) };
}

/**
 * Se sintoniza con un objeto mágico que lleva, o deja de estarlo. Hasta tres a la vez, y fuera de la pelea.
 * shortcut: no exige el descanso corto que pide el Manual; pedirlo si la mesa lo quiere al pie de la letra.
 */
export async function sintonizar(tx: TransactionSql, id: string, objetoId: string, si: boolean) {
  await anotarPuesto(tx, id);
  const { fila } = await leer(tx, id);
  const suyos = await tx<
    { id: string; nombre: string; sintonizado: boolean; lanzador: boolean | null }[]
  >`select o.id, o.nombre, i.sintonizado, (o.datos->>'sintonia_de_lanzador')::boolean as lanzador
    from inventario i join objeto o on o.id = i.objeto_id
    where i.personaje_id = ${id} and (o.datos->>'sintonia')::boolean`;
  const o = suyos.find((x) => x.id === objetoId);
  if (!o) throw new ErrorImportacion(`${fila.nombre} no lleva ese objeto, o no pide sintonía.`);
  if (o.sintonizado === si) return { nombre: o.nombre, ca: fila.ca + fila.magia.ca };
  const [co] = await tx`select 1 from combate where campania_id = ${fila.campania_id} and estado = 'activo'`;
  if (co) throw new ErrorImportacion("Sintonizarse lleva un rato en calma: esperá a que termine el combate.");
  const con = suyos.filter((x) => x.sintonizado).map((x) => x.nombre);
  if (si && con.length >= MAX_SINTONIAS)
    throw new ErrorImportacion(
      `Ya hay sintonía con ${MAX_SINTONIAS} objetos (${con.join(", ")}): primero hay que dejar uno.`,
    );
  if (si && o.lanzador && !fila.conjuros.length)
    throw new ErrorImportacion(`${o.nombre} solo sirve a quien lanza conjuros.`);
  await tx`update inventario set sintonizado = ${si} where personaje_id = ${id} and objeto_id = ${objetoId}`;
  // Puede cambiarle un atributo (el Amuleto de salud, el Cinturón): la CA se vuelve a calcular.
  await ajustarCa(tx, id);
  const { fila: queda } = await leer(tx, id);
  await tx`insert into evento (campania_id, tipo, actor, datos) values (${fila.campania_id}, 'equipo', ${id},
    ${tx.json({ texto: `${fila.nombre} ${si ? "se sintoniza con" : "deja la sintonía con"} ${o.nombre}` })})`;
  return { nombre: o.nombre, ca: (queda.ca + queda.magia.ca) as number };
}

/** El jugador lo hace desde su ficha. */
export async function cambiarSintonia(perfilId: string, codigoSala: string, objetoId: string, si: boolean) {
  const [p] = await db()`select p.id from personaje p join campania c on c.id = p.campania_id
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
      and p.estado <> 'muerto'`;
  if (!p) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
  return db().begin((tx) => sintonizar(tx, p.id, objetoId, si));
}

/** El jugador cambia lo que lleva puesto, desde su ficha. En combate, solo el escudo y en su turno. */
export async function cambiarPuesto(perfilId: string, codigoSala: string, nuevo: Puesto) {
  const [p] = await db()`select p.id, p.campania_id from personaje p join campania c on c.id = p.campania_id
    where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
      and p.estado <> 'muerto'`;
  if (!p) throw new ErrorImportacion("Todavía no tenés personaje en esta sala.");
  await exigirTurno(p.campania_id, p.id);
  return db().begin((tx) => ponerse(tx, p.id, nuevo));
}
