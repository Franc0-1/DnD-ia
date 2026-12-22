import { ErrorReglas } from "./azar";
import { modificador } from "./ficha";

// Viajes, comida, caídas y saltos (SRD 5.1).

/** Cada casilla del mapa de la región son 3 millas: una hora a paso normal. */
export const MILLAS_POR_CASILLA = 3;

/** Los ritmos de viaje: millas por hora y lo que cambian. */
export const RITMOS = {
  rapido: { millasPorHora: 4, efecto: "-5 a la Percepción pasiva: es más fácil sorprenderlos" },
  normal: { millasPorHora: 3, efecto: null },
  lento: { millasPorHora: 2, efecto: "pueden avanzar con sigilo" },
} as const;
export type Ritmo = keyof typeof RITMOS;

/** Horas de marcha por día sin cansarse; más es marcha forzada. */
export const HORAS_DE_MARCHA = 8;

/**
 * Cuánto lleva un viaje de `casillas` del mapa: millas, horas y días (con `horasPorDia` de marcha cada día).
 * `cdMarcha`: con marcha forzada, la CD de la salvación de Constitución (10 + 1 por hora de más); null si no.
 * `aMitad`: alguien va a media velocidad (agotamiento 2 o más) y el grupo lo espera: tardan el doble.
 */
export function viaje(casillas: number, ritmo: Ritmo, horasPorDia: number = HORAS_DE_MARCHA, aMitad = false) {
  if (!Number.isInteger(casillas) || casillas < 0) throw new ErrorReglas(`Distancia inválida: ${casillas}`);
  if (!Number.isInteger(horasPorDia) || horasPorDia < 1 || horasPorDia > 24)
    throw new ErrorReglas(`Horas por día inválidas: ${horasPorDia}`);
  const millas = casillas * MILLAS_POR_CASILLA;
  const horas = Math.ceil(millas / RITMOS[ritmo].millasPorHora) * (aMitad ? 2 : 1);
  // Si llegan en menos de una jornada, es el mismo día: ni noche ni ración.
  const dias = horas < horasPorDia ? 0 : Math.ceil(horas / horasPorDia);
  const deMas = Math.min(horasPorDia, horas) - HORAS_DE_MARCHA;
  return { millas, horas, dias, cdMarcha: deMas > 0 ? 10 + deMas : null };
}

/** Días que se aguanta sin comer antes de agotarse: 3 + modificador de Constitución (al menos 1). */
export const diasSinComer = (con: number) => Math.max(1, 3 + modificador(con));

/** La CD de la salvación de Constitución del que tomó la mitad del agua que necesita en el día. */
export const CD_POCA_AGUA = 15;

/** Los paquetes que traen comida y para cuántos días. */
const PAQUETES_CON_RACIONES: [RegExp, number][] = [
  [/paquete de (explorador|mazmorra)/, 10],
  [/paquete de (ladr|artista)/, 5],
  [/paquete de sacerdote/, 2],
];
/** Las raciones que trae ese paquete recién comprado; 0 si no es uno. */
export const racionesDelPaquete = (linea: string) =>
  PAQUETES_CON_RACIONES.find(([patron]) => patron.test(sinTildes(linea)))?.[1] ?? 0;
const sinTildes = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * Cuántas raciones (días de comida) hay en una línea del equipo: "Raciones (5 días)", "3 raciones", "Raciones"
 * (una), o un paquete que trae comida (las suyas, o lo que diga entre paréntesis).
 */
export function racionesEn(linea: string): number {
  const t = sinTildes(linea);
  if (/sin raciones/.test(t)) return 0;
  const n = /raci\D*?(\d+)|(\d+)\D*?raci/.exec(t);
  if (n) return Number(n[1] ?? n[2]);
  if (/raci/.test(t)) return 1;
  return racionesDelPaquete(linea);
}

/** La línea del equipo después de comer una ración de ella; null si ya no queda nada que anotar. */
export function comerDe(linea: string): string | null {
  const quedan = racionesEn(linea) - 1;
  if (quedan < 0) throw new ErrorReglas(`No hay raciones en "${linea}"`);
  if (racionesDelPaquete(linea)) {
    const base = linea.replace(/\s*\((sin raciones|raciones: \d+)\)$/i, "");
    return quedan ? `${base} (raciones: ${quedan})` : `${base} (sin raciones)`;
  }
  return quedan ? `Raciones (${quedan} ${quedan === 1 ? "día" : "días"})` : null;
}

/** Los dados de daño contundente de una caída: 1d6 cada 10 pies, hasta 20d6. null si es menos de 10 pies. */
export function danioDeCaida(pies: number): string | null {
  if (!Number.isInteger(pies) || pies < 0) throw new ErrorReglas(`Altura inválida: ${pies}`);
  const d = Math.min(20, Math.floor(pies / 10));
  return d ? `${d}d6` : null;
}

/**
 * Hasta dónde salta, en pies: a lo largo, tanto como su Fuerza; a lo alto, 3 + su modificador de Fuerza. Sin
 * carrerilla (10 pies corriendo antes), la mitad.
 */
export function salto(fuerza: number, tipo: "largo" | "alto", carrerilla: boolean): number {
  const lleno = tipo === "largo" ? fuerza : Math.max(0, 3 + modificador(fuerza));
  return carrerilla ? lleno : Math.floor(lleno / 2);
}
