import { reconocerClase } from "./clases";
import type { EspaciosConjuro } from "./descansos";
import { clasesDe, type ConClases } from "./multiclase";

// Espacios por nivel de conjuro (1.º a 9.º) de un lanzador completo, según su nivel de clase (SRD 5.1).
const COMPLETO = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

const normal = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Las subclases de guerrero y pícaro que lanzan conjuros de mago (Manual del Jugador, no SRD). */
const ARCANAS: Partial<Record<string, string[]>> = {
  guerrero: ["caballero arcano", "eldritch"],
  picaro: ["bribon arcano", "embaucador arcano", "arcane trickster"],
};
export const esSubclaseArcana = (clase: string, subclase: string | null) => {
  const claves = ARCANAS[reconocerClase(clase) ?? ""];
  return !!claves && !!subclase && claves.some((k) => normal(subclase).includes(k));
};

const fila = (n: number): Record<string, number> =>
  Object.fromEntries((COMPLETO[n - 1] ?? []).map((max, i) => [String(i + 1), max]));

/**
 * Cuántos espacios de cada nivel tiene un personaje de esa clase, subclase y nivel. Paladín y explorador lanzan
 * desde el nivel 2 con la mitad (redondeando para arriba); el caballero y el bribón arcanos, desde el 3 con un
 * tercio; el brujo tiene pocos, todos del mismo nivel (magia de pacto).
 */
export function espaciosMaximos(
  clase: string,
  nivel: number,
  subclase: string | null = null,
): Record<string, number> {
  const c = reconocerClase(clase);
  if (c === "bardo" || c === "clerigo" || c === "druida" || c === "hechicero" || c === "mago")
    return fila(nivel);
  if ((c === "paladin" || c === "explorador") && nivel >= 2) return fila(Math.ceil(nivel / 2));
  if (nivel >= 3 && esSubclaseArcana(clase, subclase)) return fila(Math.ceil(nivel / 3));
  if (c === "brujo") {
    const cuantos = nivel >= 17 ? 4 : nivel >= 11 ? 3 : nivel >= 2 ? 2 : 1;
    return { [String(Math.min(5, Math.ceil(nivel / 2)))]: cuantos };
  }
  return {};
}

/**
 * Los espacios comunes de un personaje con sus clases: con una sola que lanza, los de su tabla; con varias, los de
 * un lanzador completo cuyo nivel suma los de las completas, la mitad de paladín y explorador y un tercio de las
 * subclases arcanas (cada uno redondeado para abajo). Los del brujo van aparte.
 */
function espaciosComunes(p: ConClases): Record<string, number> {
  const lanzan = clasesDe(p)
    .filter((c) => c.id !== "brujo")
    .map((c) => ({ ...c, propios: espaciosMaximos(c.clase, c.nivel, c.subclase) }))
    .filter((c) => Object.keys(c.propios).length > 0);
  if (lanzan.length < 2) return lanzan[0]?.propios ?? {};
  const parte = (c: (typeof lanzan)[number]) =>
    c.id === "paladin" || c.id === "explorador" ? 2 : c.id === "guerrero" || c.id === "picaro" ? 3 : 1;
  return fila(lanzan.reduce((n, c) => n + Math.floor(c.nivel / parte(c)), 0));
}

/**
 * Los espacios de hoy: el máximo sale de las clases y sus niveles, más los que creó con puntos de hechicería;
 * de lo guardado solo cuentan los usados y esos extra.
 */
export function espaciosDe(p: ConClases, guardados: EspaciosConjuro): EspaciosConjuro {
  const base = espaciosComunes(p);
  const brujo = clasesDe(p).find((c) => c.id === "brujo");
  const pactos = brujo ? espaciosMaximos("brujo", brujo.nivel) : {};
  const niveles = [
    ...new Set([
      ...Object.keys(base),
      ...Object.keys(pactos),
      ...Object.keys(guardados).filter((n) => guardados[n]!.extra),
    ]),
  ];
  return Object.fromEntries(
    niveles
      .sort((a, b) => Number(a) - Number(b))
      .map((n) => {
        const extra = guardados[n]?.extra ?? 0;
        const pacto = pactos[n] ?? 0;
        const max = (base[n] ?? 0) + pacto + extra;
        const usados = Math.max(0, Math.min(max, guardados[n]?.usados ?? 0));
        return [
          n,
          {
            max,
            usados,
            ...(extra && { extra }),
            ...(pacto && {
              pacto,
              pacto_usados: Math.min(pacto, usados, guardados[n]?.pacto_usados ?? usados),
            }),
          },
        ];
      }),
  );
}
