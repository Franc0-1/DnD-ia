/** Devuelve un número en [0, 1). Se inyecta en cada tirada para que los tests sean reproducibles. */
export type Rng = () => number;

/** Azar real para el juego. */
export const rngDelSistema: Rng = Math.random;

/** Generador con semilla (mulberry32): misma semilla, mismas tiradas. */
export function crearRng(semilla: number): Rng {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Entero entre min y max, ambos incluidos. */
export function entero(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

export class ErrorReglas extends Error {
  override name = "ErrorReglas";
}
