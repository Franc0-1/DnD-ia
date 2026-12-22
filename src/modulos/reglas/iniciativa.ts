import { ErrorReglas, entero, type Rng } from "./azar";

export interface Combatiente {
  id: string;
  bonoIniciativa: number;
  /** Instinto salvaje del bárbaro: tira dos y se queda con el mejor. */
  ventaja?: boolean;
}

export interface Orden {
  ids: string[];
  /** Posición del que tiene el turno. */
  indice: number;
  ronda: number;
}

/**
 * El orden de los turnos, de mayor a menor. Empate: gana el de más bono, y si siguen empatados, al azar.
 * (El desempate por bono es una variante: el SRD deja que lo decidan el DM y los jugadores.)
 */
export const ordenarIniciativa = <T extends { total: number; bono: number }>(
  tiradas: readonly T[],
  rng: Rng,
) =>
  tiradas
    .map((t) => ({ t, desempate: rng() }))
    .sort((a, b) => b.t.total - a.t.total || b.t.bono - a.t.bono || b.desempate - a.desempate)
    .map(({ t }) => t);

/** Tira iniciativa por todos y los ordena. */
export function tirarIniciativa(combatientes: readonly Combatiente[], rng: Rng) {
  const tiradas = combatientes.map((c) => {
    const natural = c.ventaja ? Math.max(entero(rng, 1, 20), entero(rng, 1, 20)) : entero(rng, 1, 20);
    return { id: c.id, natural, total: natural + c.bonoIniciativa, bono: c.bonoIniciativa };
  });
  return ordenarIniciativa(tiradas, rng).map(({ id, natural, total }) => ({ id, natural, total }));
}

/** Rechaza un orden imposible (por ejemplo, rearmado desde la base). */
export function validarOrden(o: Orden): Orden {
  const ok =
    o.ids.length > 0 &&
    new Set(o.ids).size === o.ids.length &&
    Number.isInteger(o.indice) &&
    o.indice >= 0 &&
    o.indice < o.ids.length &&
    Number.isInteger(o.ronda) &&
    o.ronda >= 1;
  if (!ok) throw new ErrorReglas(`Orden de turnos inválido: ${JSON.stringify(o)}`);
  return o;
}

export function empezarOrden(ids: readonly string[]): Orden {
  return validarOrden({ ids: [...ids], indice: 0, ronda: 1 });
}

/** Pasa al siguiente que pueda jugar (por ejemplo, saltea a los muertos). Al dar la vuelta suma una ronda. */
export function siguienteTurno(o: Orden, puedeJugar: (id: string) => boolean = () => true): Orden {
  validarOrden(o);
  let { indice, ronda } = o;
  for (let paso = 0; paso < o.ids.length; paso++) {
    indice++;
    if (indice >= o.ids.length) {
      indice = 0;
      ronda++;
    }
    if (puedeJugar(o.ids[indice]!)) return { ...o, indice, ronda };
  }
  throw new ErrorReglas("Nadie puede jugar en este combate");
}

/** Saca a alguien del orden (huyó o murió) sin cambiar de quién es el turno. */
export function quitarDelOrden(o: Orden, id: string): Orden {
  validarOrden(o);
  const pos = o.ids.indexOf(id);
  if (pos === -1) return o;
  const ids = o.ids.filter((x) => x !== id);
  if (ids.length === 0) throw new ErrorReglas("Un combate necesita al menos un participante");
  // Si sale alguien anterior al actual, el índice retrocede; si sale el actual, el turno pasa al que seguía.
  let indice = pos < o.indice ? o.indice - 1 : o.indice;
  let ronda = o.ronda;
  if (indice >= ids.length) {
    // Salió el último en actuar: el siguiente es el primero, en una ronda nueva.
    indice = 0;
    ronda++;
  }
  return { ...o, ids, indice, ronda };
}
