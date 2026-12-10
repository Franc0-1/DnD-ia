import datos from "./conjuros.json";
import type { Clase } from "@/modulos/reglas";

/**
 * Catálogo de conjuros del Manual del Jugador: solo los datos de juego (nivel, escuela, clases, tiempo, alcance,
 * duración), sin las descripciones. Lo generó un script desde el PDF del grupo (docs/guia 5e, fuera de git).
 * Vive en personajes (solo servidor) y no en reglas, para no mandarlo al navegador.
 */
export interface Conjuro {
  nombre: string;
  ingles: string;
  /** 0 = truco. */
  nivel: number;
  escuela: string;
  ritual: boolean;
  tiempo: string;
  alcance: string;
  duracion: string;
  concentracion: boolean;
  clases: Clase[];
}

export const CONJUROS = datos as Conjuro[];

const clave = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const POR_NOMBRE = new Map(
  CONJUROS.flatMap((c) => [[clave(c.nombre), c] as const, [clave(c.ingles), c] as const]),
);

/** Busca por nombre en castellano o en inglés, sin importar tildes ni mayúsculas. */
export const buscarConjuro = (nombre: string) => POR_NOMBRE.get(clave(nombre));

export const conjurosDe = (clase: Clase, nivel: number) =>
  CONJUROS.filter((c) => c.nivel === nivel && c.clases.includes(clase));
