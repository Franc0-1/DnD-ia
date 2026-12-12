import { reconocerClase } from "./clases";
import type { EspaciosConjuro } from "./descansos";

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
  const fila = (n: number) =>
    Object.fromEntries((COMPLETO[n - 1] ?? []).map((max, i) => [String(i + 1), max]));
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
 * Los espacios de hoy: el máximo sale de la clase y el nivel, más los que creó con puntos de hechicería;
 * de lo guardado solo cuentan los usados y esos extra.
 */
export function espaciosDe(
  clase: string,
  subclase: string | null,
  nivel: number,
  guardados: EspaciosConjuro,
): EspaciosConjuro {
  const base = espaciosMaximos(clase, nivel, subclase);
  const niveles = [
    ...new Set([...Object.keys(base), ...Object.keys(guardados).filter((n) => guardados[n]!.extra)]),
  ];
  return Object.fromEntries(
    niveles
      .sort((a, b) => Number(a) - Number(b))
      .map((n) => {
        const extra = guardados[n]?.extra ?? 0;
        const max = (base[n] ?? 0) + extra;
        return [
          n,
          { max, usados: Math.max(0, Math.min(max, guardados[n]?.usados ?? 0)), ...(extra && { extra }) },
        ];
      }),
  );
}
