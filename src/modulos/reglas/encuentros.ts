import { ErrorReglas, entero, type Rng } from "./azar";
import { bonoCompetencia } from "./ficha";

/** XP que da un monstruo según su valor de desafío (SRD 5.1). */
const XP_POR_VD = new Map<number, number>([
  [0, 10],
  [0.125, 25],
  [0.25, 50],
  [0.5, 100],
  [1, 200],
  [2, 450],
  [3, 700],
  [4, 1100],
  [5, 1800],
  [6, 2300],
  [7, 2900],
  [8, 3900],
  [9, 5000],
  [10, 5900],
  [11, 7200],
  [12, 8400],
  [13, 10000],
  [14, 11500],
  [15, 13000],
  [16, 15000],
  [17, 18000],
  [18, 20000],
  [19, 22000],
  [20, 25000],
  [21, 33000],
  [22, 41000],
  [23, 50000],
  [24, 62000],
  [25, 75000],
  [26, 90000],
  [27, 105000],
  [28, 120000],
  [29, 135000],
  [30, 155000],
]);

export function xpPorVd(vd: number): number {
  const xp = XP_POR_VD.get(vd);
  if (xp === undefined) throw new ErrorReglas(`Valor de desafío inválido: ${vd}`);
  return xp;
}

export type Dificultad = "facil" | "media" | "dificil" | "mortal";

// Tabla propia (el SRD no trae umbrales de encuentro). Un encuentro "media" vale, por personaje,
// un cuarto de la XP de un monstruo de VD igual a su nivel. Se ajusta jugando.
const FACTOR: Record<Dificultad, number> = { facil: 0.5, media: 1, dificil: 1.5, mortal: 2 };

export function presupuestoXp(niveles: readonly number[], dificultad: Dificultad): number {
  if (niveles.length === 0) throw new ErrorReglas("Hace falta al menos un personaje");
  niveles.forEach(bonoCompetencia); // valida que cada nivel vaya de 1 a 20
  return Math.round(niveles.reduce((s, n) => s + (xpPorVd(n) / 4) * FACTOR[dificultad], 0));
}

/** Muchos monstruos pegan más que su XP sugiere (más acciones por ronda): se cuenta su XP con un recargo. */
export function multiplicadorPorCantidad(monstruos: number, jugadores: number): number {
  if (monstruos === 1 || monstruos <= jugadores / 2) return 1;
  if (monstruos <= jugadores) return 1.25;
  if (monstruos <= jugadores * 2) return 1.5;
  return 2;
}

/**
 * Qué tan difícil es un encuentro ya armado, con el mismo criterio que `armarEncuentro`: una dificultad llega
 * hasta su presupuesto. Por debajo de la mitad del fácil, "trivial"; por encima del difícil, "mortal".
 */
export function dificultadDe(niveles: readonly number[], vds: readonly number[]) {
  const xpAjustada = Math.round(
    vds.reduce((s, vd) => s + xpPorVd(vd), 0) * multiplicadorPorCantidad(vds.length, niveles.length),
  );
  const dificultad =
    xpAjustada <= presupuestoXp(niveles, "facil") / 2
      ? "trivial"
      : ((["facil", "media", "dificil"] as const).find((d) => xpAjustada <= presupuestoXp(niveles, d)) ??
        "mortal");
  return { dificultad, xpAjustada };
}

export interface MonstruoDisponible {
  slug: string;
  vd: number;
}

export interface Encuentro {
  monstruos: MonstruoDisponible[];
  presupuesto: number;
  xpBase: number;
  xpAjustada: number;
}

/**
 * Arma un encuentro al azar con hasta dos tipos de monstruo, sumando hasta llenar el presupuesto.
 * Si ninguno entra, pone uno solo del más débil disponible.
 */
export function armarEncuentro(p: {
  niveles: readonly number[];
  dificultad: Dificultad;
  disponibles: readonly MonstruoDisponible[];
  rng: Rng;
  maxMonstruos?: number;
}): Encuentro {
  if (p.disponibles.length === 0) throw new ErrorReglas("No hay monstruos disponibles");
  const presupuesto = presupuestoXp(p.niveles, p.dificultad);
  const jugadores = p.niveles.length;
  const max = p.maxMonstruos ?? 12;
  const ajustada = (ms: readonly MonstruoDisponible[]) =>
    ms.reduce((s, m) => s + xpPorVd(m.vd), 0) * multiplicadorPorCantidad(ms.length, jugadores);

  const entran = p.disponibles.filter((m) => xpPorVd(m.vd) <= presupuesto);
  if (entran.length === 0) {
    const masDebil = [...p.disponibles].sort((a, b) => a.vd - b.vd)[0]!;
    return {
      monstruos: [masDebil],
      presupuesto,
      xpBase: xpPorVd(masDebil.vd),
      xpAjustada: ajustada([masDebil]),
    };
  }

  const tipos: MonstruoDisponible[] = [];
  const pool = [...entran];
  while (tipos.length < 2 && pool.length > 0)
    tipos.push(pool.splice(entero(p.rng, 0, pool.length - 1), 1)[0]!);

  const monstruos: MonstruoDisponible[] = [tipos[0]!];
  while (monstruos.length < max) {
    const opciones = tipos.filter((t) => ajustada([...monstruos, t]) <= presupuesto);
    if (opciones.length === 0) break;
    monstruos.push(opciones[entero(p.rng, 0, opciones.length - 1)]!);
  }
  return {
    monstruos,
    presupuesto,
    xpBase: monstruos.reduce((s, m) => s + xpPorVd(m.vd), 0),
    xpAjustada: ajustada(monstruos),
  };
}
