import "server-only";
import type { TransactionSql } from "postgres";
import { ErrorSala } from "@/modulos/campania";
import { db } from "@/modulos/db";
import {
  curar,
  ErrorReglas,
  pagarMonedas,
  rngDelSistema,
  sumarMonedas,
  textoPrecio,
  tirar,
  type Rng,
} from "@/modulos/reglas";
import { gastarAccion } from "./combate";
import {
  ErrorHerramienta,
  guardarMonedas,
  guardarVida,
  monedasDe,
  ponerEnInventario,
  sacarDeInventario,
  vidaDe,
} from "./herramienta";

// Una tienda abierta es un PNJ con mercancía. La abre el DM (abrir_tienda) y se cierra al cambiar de escena.

export async function tiendasAbiertas(sql: TransactionSql | ReturnType<typeof db>, campaniaId: string) {
  const filas = await sql<
    {
      pnj_id: string;
      mercader: string;
      objeto_id: string;
      nombre: string;
      precio_pc: number;
      stock: number;
    }[]
  >`select n.id as pnj_id, n.nombre as mercader, o.id as objeto_id, o.nombre, m.precio_pc, m.stock
    from mercancia m join pnj n on n.id = m.pnj_id join objeto o on o.id = m.objeto_id
    where n.campania_id = ${campaniaId} and m.stock > 0 order by n.nombre, m.precio_pc`;
  const tiendas = new Map<
    string,
    { pnjId: string; mercader: string; objetos: Omit<(typeof filas)[number], "pnj_id" | "mercader">[] }
  >();
  for (const { pnj_id, mercader, ...o } of filas) {
    if (!tiendas.has(pnj_id)) tiendas.set(pnj_id, { pnjId: pnj_id, mercader, objetos: [] });
    tiendas.get(pnj_id)!.objetos.push(o);
  }
  return [...tiendas.values()];
}

/** El jugador compra una unidad: paga con sus monedas (con cambio), el mercader pierde stock y queda en el registro. */
export async function comprar(perfilId: string, codigoSala: string, pnjId: string, objetoId: string) {
  return db().begin(async (tx) => {
    const [p] = await tx`select p.* from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado <> 'muerto' for update of p`;
    if (!p) throw new ErrorSala("Para comprar necesitás un personaje en esta sala.");
    const [m] = await tx`select m.precio_pc, m.stock, o.nombre, n.nombre as mercader from mercancia m
      join pnj n on n.id = m.pnj_id join objeto o on o.id = m.objeto_id
      where m.pnj_id = ${pnjId} and m.objeto_id = ${objetoId} and n.campania_id = ${p.campania_id}
      for update of m`;
    if (!m || m.stock === 0) throw new ErrorSala("Eso ya no está a la venta.");
    let quedan;
    try {
      quedan = pagarMonedas(monedasDe(p), m.precio_pc);
    } catch (e) {
      if (e instanceof ErrorReglas) throw new ErrorSala(e.message);
      throw e;
    }
    await guardarMonedas(tx, p.id, quedan);
    await tx`update mercancia set stock = stock - 1 where pnj_id = ${pnjId} and objeto_id = ${objetoId}`;
    await ponerEnInventario(tx, p.id, objetoId, 1);
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'compra', ${p.id},
      ${tx.json({ texto: `${p.nombre} le compró ${m.nombre} a ${m.mercader} por ${textoPrecio(m.precio_pc)}` })})`;
    return p.campania_id as string;
  });
}

/**
 * El jugador le vende una unidad de lo que lleva a un mercader con la tienda abierta, por la mitad del precio (las
 * gemas y las obras de arte, por lo que valen).
 * shortcut: solo lo que tiene precio (lo comprado, el botín mágico); el equipo inicial se vende charlando con el DM.
 */
export async function vender(perfilId: string, codigoSala: string, pnjId: string, objetoId: string) {
  return db().begin(async (tx) => {
    const [p] = await tx`select p.* from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado <> 'muerto' for update of p`;
    if (!p) throw new ErrorSala("Para vender necesitás un personaje en esta sala.");
    const [n] = await tx`select n.nombre from pnj n where n.id = ${pnjId} and n.campania_id = ${p.campania_id}
      and exists (select 1 from mercancia m where m.pnj_id = n.id and m.stock > 0)`;
    if (!n) throw new ErrorSala("Esa tienda ya cerró.");
    const [o] =
      await tx`select o.nombre, o.precio_pc, o.tipo from inventario i join objeto o on o.id = i.objeto_id
      where i.personaje_id = ${p.id} and i.objeto_id = ${objetoId} for update of i`;
    if (!o) throw new ErrorSala("Ya no tenés eso.");
    const paga = Math.floor((o.precio_pc ?? 0) / (o.tipo === "tesoro" ? 1 : 2));
    if (paga === 0) throw new ErrorSala(`${o.nombre} no tiene precio: vendéselo charlando con el DM.`);
    await sacarDeInventario(tx, p.id, objetoId);
    await guardarMonedas(tx, p.id, sumarMonedas(monedasDe(p), paga));
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'compra', ${p.id},
      ${tx.json({ texto: `${p.nombre} le vendió ${o.nombre} a ${n.nombre} por ${textoPrecio(paga)}` })})`;
    return p.campania_id as string;
  });
}

/**
 * El jugador toma una poción de curación que lleva: el servidor tira lo que cura y la descuenta. En combate es su
 * acción: en su turno y si todavía la tiene.
 */
export async function tomarPocion(
  perfilId: string,
  codigoSala: string,
  objetoId: string,
  rng: Rng = rngDelSistema,
) {
  return db().begin(async (tx) => {
    const [p] = await tx`select p.*, c.modo_muerte from personaje p join campania c on c.id = p.campania_id
      where c.codigo_sala = ${codigoSala} and c.deleted_at is null and p.perfil_id = ${perfilId}
        and p.estado <> 'muerto' for update of p`;
    if (!p) throw new ErrorSala("Todavía no tenés personaje en esta sala.");
    const [o] = await tx`select o.nombre, o.datos->>'cura' as cura, i.cantidad from inventario i
      join objeto o on o.id = i.objeto_id
      where i.personaje_id = ${p.id} and i.objeto_id = ${objetoId} for update of i`;
    if (!o?.cura) throw new ErrorSala("No tenés esa poción.");
    if (p.estado !== "consciente")
      throw new ErrorSala("Inconsciente no podés tomar nada: pedile a alguien del grupo que te la dé.");
    const c = { tx, campaniaId: p.campania_id as string, rng };
    try {
      await gastarAccion(c, p, "tomar una poción");
    } catch (e) {
      if (e instanceof ErrorHerramienta) throw new ErrorSala(e.message);
      throw e;
    }
    const curado = tirar(o.cura, rng).total;
    const v = curar(vidaDe(p), curado);
    await guardarVida(c, p.id, v);
    await sacarDeInventario(tx, p.id, objetoId);
    await tx`insert into evento (campania_id, tipo, actor, datos) values (${p.campania_id}, 'pocion', ${p.id},
      ${tx.json({ texto: `${p.nombre} tomó ${o.nombre} y recuperó ${curado} PV (${v.pv}/${v.pvMax})` })})`;
    return { curado, pv: v.pv, pvMax: v.pvMax };
  });
}
