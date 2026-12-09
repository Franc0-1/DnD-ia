import { ErrorReglas } from "./azar";
import { bonoCompetencia } from "./ficha";

/** Dado de golpe de cada clase del SRD 5.1. */
const DADO_DE_GOLPE = {
  barbaro: 12,
  bardo: 8,
  brujo: 8,
  clerigo: 8,
  druida: 8,
  explorador: 10,
  guerrero: 10,
  hechicero: 6,
  mago: 6,
  monje: 8,
  paladin: 10,
  picaro: 8,
} as const;
export type Clase = keyof typeof DADO_DE_GOLPE;

const EN_INGLES: Record<string, Clase> = {
  barbarian: "barbaro",
  bard: "bardo",
  warlock: "brujo",
  cleric: "clerigo",
  druid: "druida",
  ranger: "explorador",
  fighter: "guerrero",
  sorcerer: "hechicero",
  wizard: "mago",
  monk: "monje",
  paladin: "paladin",
  rogue: "picaro",
};

/** Reconoce la clase como venga ("Guerrero", " pícaro ", "Fighter"). null si no es del SRD. */
export function reconocerClase(texto: string): Clase | null {
  const c = texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();
  if (Object.hasOwn(DADO_DE_GOLPE, c)) return c as Clase;
  return EN_INGLES[c] ?? null;
}

export function dadoDeGolpe(clase: string): number {
  const c = reconocerClase(clase);
  if (!c) throw new ErrorReglas(`Clase desconocida: "${clase}"`);
  return DADO_DE_GOLPE[c];
}

/** PV máximos con el promedio por nivel: máximo del dado en el nivel 1, y la mitad + 1 después. */
export function pvMaximos(clase: string, nivel: number, modCon: number): number {
  bonoCompetencia(nivel); // valida que el nivel vaya de 1 a 20
  const caras = dadoDeGolpe(clase);
  // Cada nivel da al menos 1 PV, aunque la Constitución sea muy baja.
  return Math.max(1, caras + modCon) + (nivel - 1) * Math.max(1, caras / 2 + 1 + modCon);
}
