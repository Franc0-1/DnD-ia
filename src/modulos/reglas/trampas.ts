import { entero, type Rng } from "./azar";
import type { Atributo } from "./ficha";
import type { TipoDanio } from "./danio";

// Trampas: la CD y el daño salen del peligro y del nivel del grupo (las tablas de trampas de la guía del DM, 5e).

export const PELIGROS = ["leve", "peligrosa", "mortal"] as const;
export type Peligro = (typeof PELIGROS)[number];

export const TRAMPAS: readonly { nombre: string; salvacion: Atributo; tipo: TipoDanio }[] = [
  { nombre: "Foso oculto", salvacion: "des", tipo: "contundente" },
  { nombre: "Dardos envenenados", salvacion: "con", tipo: "veneno" },
  { nombre: "Hoja oscilante", salvacion: "des", tipo: "cortante" },
  { nombre: "Runa de fuego", salvacion: "des", tipo: "fuego" },
  { nombre: "Techo que se derrumba", salvacion: "des", tipo: "contundente" },
  { nombre: "Glifo helado", salvacion: "con", tipo: "frio" },
];

/** CD de la salvación (y de encontrarla o desarmarla), entre estos dos valores. */
const CD: Record<Peligro, [number, number]> = { leve: [10, 11], peligrosa: [12, 15], mortal: [16, 20] };
/** d10 de daño por nivel del grupo: 1–4, 5–10, 11–16 y 17–20. */
const D10: Record<Peligro, number[]> = {
  leve: [1, 2, 4, 10],
  peligrosa: [2, 4, 10, 18],
  mortal: [4, 10, 18, 24],
};

export interface Trampa {
  nombre: string;
  salvacion: Atributo;
  cd: number;
  danio: string;
  tipo: TipoDanio;
}

/** Arma una trampa: si no se pide una en particular, sale una al azar del catálogo. */
export function crearTrampa(peligro: Peligro, nivel: number, rng: Rng, nombre?: string): Trampa {
  const base = TRAMPAS.find((t) => t.nombre === nombre) ?? TRAMPAS[entero(rng, 0, TRAMPAS.length - 1)]!;
  const escalon = nivel <= 4 ? 0 : nivel <= 10 ? 1 : nivel <= 16 ? 2 : 3;
  const [min, max] = CD[peligro];
  return { ...base, cd: entero(rng, min, max), danio: `${D10[peligro][escalon]}d10` };
}
