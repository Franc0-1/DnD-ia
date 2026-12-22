import type { Arma } from "./armas";
import { tieneRasgo, type ConEquipo } from "./competencias";
import { clasesDe, enClase } from "./multiclase";
import { golpesDe } from "./rasgos";

// Cuántas veces pega un personaje en su turno: la acción Atacar, un conjuro de ataque y la acción adicional.

/** Lo que hizo en un turno (`clave`) y que cambia cuánto puede pegar. */
export interface EsteTurno {
  clave: string;
  /** Oleada de acción: una acción más. */
  oleada?: boolean;
  /** Ráfaga de golpes: dos golpes desarmados con la adicional. */
  rafaga?: boolean;
  /** Conjuro acelerado: uno de acción sale con la adicional. */
  acelerado?: boolean;
  conjuros?: {
    nombre: string;
    rayos: number;
    adicional: boolean;
    nivel?: number;
    /** El espacio que gastó. */
    espacio?: number;
    /** Ya se resolvió su área. */
    area?: boolean;
    /** Lo lanzó escondido (Emboscada mágica): salvan con desventaja. */
    emboscada?: boolean;
  }[];
  /** Lo demás que gastó su acción (esquivar, tomar una poción) o la adicional (la furia). */
  otras?: { que: string; adicional: boolean }[];
  /** Subió o bajó de su montura: una vez por turno. */
  monto?: boolean;
  /** La montura ya corrió, se destrabó o esquivó. */
  montura?: boolean;
}

/** Lo anotado de ese turno, o en blanco si lo que hay es de otro. */
export const deEsteTurno = (t: EsteTurno | undefined, clave: string): EsteTurno =>
  t?.clave === clave ? t : { clave };

/** Un ataque del turno propio (los de reacción no cuentan). */
export interface Golpe {
  turno: string;
  /** "varios": Descarga o Ataque giratorio (todos son una sola acción); "aparte": Rompehordas, que no gasta nada. */
  uso: "arma" | "conjuro" | "adicional" | "rafaga" | "acelerar" | "varios" | "aparte";
  con: string;
  /** Un conjuro que pega sin tirar (a uno o a varios): cuenta el conjuro, no cada objetivo. */
  seguro?: boolean;
  /** Un conjuro que se lanza con la acción adicional. */
  adicional?: boolean;
}

/** Cuántos ataques da la acción Atacar: Ataque extra, el Colegio del Valor y el Filo sediento del brujo. */
export function ataquesConAtacar(p: ConEquipo) {
  const valor = enClase(p, "bardo");
  const doble =
    (valor.nivel >= 6 && /valor|valentia/i.test(valor.subclase ?? "")) ||
    (enClase(p, "brujo").nivel >= 5 && tieneRasgo(p, /filo sediento|thirsting blade/));
  return Math.max(golpesDe(p).ataques, doble ? 2 : 1);
}

/** Cuántos ataques hace un conjuro cada vez que se lanza; `espacio`: el nivel del que gastó. */
export function rayosDe(conjuro: string, nivel: number, espacio = 0) {
  if (conjuro === "Rayo abrasador") return 3 + Math.max(0, espacio - 2);
  if (conjuro === "Estallido arcano") return nivel >= 17 ? 4 : nivel >= 11 ? 3 : nivel >= 5 ? 2 : 1;
  return 1;
}

/** Qué le da un golpe con la acción adicional, sin contar la segunda arma; null si nada. */
export function golpeAdicional(
  p: ConEquipo,
  arma: Arma | null | undefined,
  desarmado: boolean,
  t: EsteTurno,
  enFuria: boolean,
): { por: string; tras: boolean } | null {
  const sub = (c: Parameters<typeof enClase>[1], nivel: number, patron: RegExp) => {
    const x = enClase(p, c);
    return x.nivel >= nivel && patron.test((x.subclase ?? "").normalize("NFD").replace(/\p{M}/gu, ""));
  };
  if (desarmado && enClase(p, "monje").nivel) return { por: "artes marciales", tras: true };
  if (enFuria && sub("barbaro", 3, /berser|frene|furi/i)) return { por: "frenesí", tras: false };
  if (sub("clerigo", 1, /guerra|war/i)) return { por: "clérigo de guerra", tras: true };
  if (t.otras?.some((x) => x.que === "correr" && !x.adicional) && tieneRasgo(p, /^dote: cargar/))
    return { por: "cargar (+5 al daño)", tras: false };
  if (
    t.conjuros?.length &&
    (sub("guerrero", 7, /arcano|sobrenatural|eldritch/i) || sub("bardo", 14, /valor|valentia/i))
  )
    return { por: "magia de guerra", tras: false };
  if (!arma) return null;
  if (/^(Alabarda|Guja|Bastón)$/.test(arma.nombre) && tieneRasgo(p, /experto en armas de asta|polearm/))
    return { por: "experto en armas de asta", tras: true };
  if (arma.nombre === "Ballesta de mano" && tieneRasgo(p, /experto en ballestas|crossbow expert/))
    return { por: "experto en ballestas", tras: true };
  if (!arma.largo && tieneRasgo(p, /gran experto en armas|great weapon master/))
    return { por: "gran experto en armas (solo si hizo un crítico o bajó a alguien)", tras: true };
  return null;
}

/** Lo que gastó en el turno: ataques con la acción, cuántos tenía, y las acciones adicionales. */
export function ataquesDelTurno(p: ConEquipo, t: EsteTurno, golpes: Golpe[]) {
  const nivel = clasesDe(p).reduce((n, c) => n + c.nivel, 0);
  const deConjuro = golpes.filter((g) => g.uso === "conjuro");
  const lanzados = t.conjuros ?? [];
  let acciones = golpes.some((g) => g.uso === "varios") ? 1 : 0;
  let adicionales = golpes.filter((g) => g.uso === "adicional").length + (t.rafaga ? 1 : 0);
  for (const nombre of new Set([...lanzados.map((x) => x.nombre), ...deConjuro.map((g) => g.con)])) {
    const veces = lanzados.filter((x) => x.nombre === nombre);
    const suyos = deConjuro.filter((g) => g.con === nombre);
    // Los rayos que ya da lo que lanzó; si tira más que esos, es que lo lanzó otra vez.
    const sobran = suyos.filter((g) => !g.seguro).length - veces.reduce((n, x) => n + x.rayos, 0);
    const usos = Math.max(1, veces.length + Math.ceil(Math.max(0, sobran) / rayosDe(nombre, nivel)));
    if ([...veces, ...suyos].some((x) => x.adicional)) adicionales += usos;
    else acciones += usos;
  }
  if (t.acelerado && acciones) {
    acciones--;
    adicionales++;
  }
  for (const x of t.otras ?? [])
    if (x.adicional) adicionales++;
    else acciones++;
  return {
    hechos: golpes.filter((g) => g.uso === "arma").length,
    max: Math.max(0, ataquesConAtacar(p) * ((t.oleada ? 2 : 1) - acciones)),
    acciones,
    adicionales,
  };
}

/** Por qué no puede hacer el último de esos golpes (o lanzar lo que anotó en `t`); null si puede. */
export function porQueNoPega(p: ConEquipo, t: EsteTurno, golpes: Golpe[]): string | null {
  const { hechos, max, acciones, adicionales } = ataquesDelTurno(p, t, golpes);
  // Con un conjuro de acción adicional, en ese turno lo único más que se lanza es un truco.
  const conNivel = (t.conjuros ?? []).filter((x) => (x.nivel ?? 0) > 0);
  if (
    (t.acelerado && conNivel.length > 1) ||
    (t.conjuros?.some((x) => x.adicional) && conNivel.some((x) => !x.adicional))
  )
    return "lanza un conjuro con la acción adicional: en ese turno, además, solo puede lanzar un truco";
  if (acciones > (t.oleada ? 2 : 1))
    return `ya usó su acción de este turno${t.otras?.some((x) => !x.adicional) ? "" : " en otro conjuro"}`;
  if (hechos > max)
    return max === 0
      ? "ya usó su acción de este turno"
      : `ya hizo ${max === 1 ? "su ataque" : `sus ${max} ataques`} de este turno`;
  if (adicionales > 1) return "ya usó su acción adicional de este turno";
  if (golpes.filter((g) => g.uso === "rafaga").length > 2)
    return "ya dio los dos golpes de la ráfaga en este turno";
  if (golpes.filter((g) => g.uso === "acelerar").length > 1)
    return "ya usó en este turno el ataque de más que da Acelerar";
  return null;
}
