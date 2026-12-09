import type { Rng } from "./azar";

/** Solo para tests: un Rng que hace salir estos d20 naturales, en orden y en ciclo. */
export function d20s(...naturales: number[]): Rng {
  let i = 0;
  return () => (naturales[i++ % naturales.length]! - 1) / 20 + 0.001;
}
