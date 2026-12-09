import { ErrorReglas } from "./azar";
import type { Condicion } from "./condiciones";

/** Tipos de daño del SRD 5.1. */
export const TIPOS_DANIO = [
  "acido",
  "contundente",
  "cortante",
  "frio",
  "fuego",
  "fuerza",
  "necrotico",
  "perforante",
  "psiquico",
  "radiante",
  "relampago",
  "trueno",
  "veneno",
] as const;
export type TipoDanio = (typeof TIPOS_DANIO)[number];

export const esTipoDanio = (s: string): s is TipoDanio => (TIPOS_DANIO as readonly string[]).includes(s);

export interface Defensas {
  resistencias?: readonly TipoDanio[];
  vulnerabilidades?: readonly TipoDanio[];
  inmunidades?: readonly TipoDanio[];
  condiciones?: readonly Condicion[];
}

/**
 * Ajusta el daño por inmunidad, resistencia (mitad, redondeando para abajo) y vulnerabilidad (doble).
 * Va antes de `aplicarDanio`. Petrificado da resistencia a todo.
 */
export function ajustarDanio(cantidad: number, tipo: TipoDanio, d: Defensas = {}): number {
  if (!Number.isInteger(cantidad) || cantidad < 0) throw new ErrorReglas(`Cantidad inválida: ${cantidad}`);
  if (d.inmunidades?.includes(tipo)) return 0;
  let total = cantidad;
  if (d.resistencias?.includes(tipo) || d.condiciones?.includes("petrificado")) total = Math.floor(total / 2);
  if (d.vulnerabilidades?.includes(tipo)) total *= 2;
  return total;
}
