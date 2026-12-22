export type PesoArmadura = "ligera" | "media" | "pesada";
interface DatosArmadura {
  base: number;
  maxDes: number;
  peso: PesoArmadura;
  nombre: string;
  /** Da desventaja en Sigilo. */
  ruidosa?: boolean;
  /** Con menos Fuerza que esta, camina 10 pies menos. */
  fuerza?: number;
}
/** Armaduras del SRD 5.1: CA base y cuánto de Destreza se suma como máximo. */
const ARMADURAS = {
  acolchada: { base: 11, maxDes: Infinity, peso: "ligera", nombre: "Armadura acolchada", ruidosa: true },
  cuero: { base: 11, maxDes: Infinity, peso: "ligera", nombre: "Armadura de cuero" },
  cuero_tachonado: { base: 12, maxDes: Infinity, peso: "ligera", nombre: "Armadura de cuero tachonado" },
  pieles: { base: 12, maxDes: 2, peso: "media", nombre: "Armadura de pieles" },
  camisote_de_mallas: { base: 13, maxDes: 2, peso: "media", nombre: "Camisote de mallas" },
  cota_de_escamas: { base: 14, maxDes: 2, peso: "media", nombre: "Cota de escamas", ruidosa: true },
  coraza: { base: 14, maxDes: 2, peso: "media", nombre: "Coraza" },
  media_armadura: { base: 15, maxDes: 2, peso: "media", nombre: "Media armadura", ruidosa: true },
  cota_de_anillas: { base: 14, maxDes: 0, peso: "pesada", nombre: "Cota de anillas", ruidosa: true },
  cota_de_malla: { base: 16, maxDes: 0, peso: "pesada", nombre: "Cota de malla", ruidosa: true, fuerza: 13 },
  bandas: { base: 17, maxDes: 0, peso: "pesada", nombre: "Armadura de bandas", ruidosa: true, fuerza: 15 },
  placas: { base: 18, maxDes: 0, peso: "pesada", nombre: "Armadura de placas", ruidosa: true, fuerza: 15 },
} satisfies Record<string, DatosArmadura>;
export type Armadura = keyof typeof ARMADURAS;

// Palabras clave en castellano e inglés, en orden: las más específicas primero ("cuero tachonado" antes que "cuero").
const CLAVES: [string, Armadura][] = [
  ["tachonad", "cuero_tachonado"],
  ["studded", "cuero_tachonado"],
  ["acolchad", "acolchada"],
  ["padded", "acolchada"],
  ["camisote", "camisote_de_mallas"],
  ["chain shirt", "camisote_de_mallas"],
  ["escamas", "cota_de_escamas"],
  ["scale", "cota_de_escamas"],
  ["media armadura", "media_armadura"],
  ["semiplacas", "media_armadura"],
  ["half plate", "media_armadura"],
  ["coraza", "coraza"],
  ["breastplate", "coraza"],
  ["anillas", "cota_de_anillas"],
  ["ring mail", "cota_de_anillas"],
  ["malla", "cota_de_malla"],
  ["chain mail", "cota_de_malla"],
  ["bandas", "bandas"],
  ["splint", "bandas"],
  ["placas", "placas"],
  ["plate", "placas"],
  ["pieles", "pieles"],
  ["hide", "pieles"],
  ["cuero", "cuero"],
  ["leather", "cuero"],
];

/** Reconoce la armadura en un texto libre ("Armadura de cuero tachonado"). null si no hay ninguna conocida. */
export function reconocerArmadura(texto: string): Armadura | null {
  const t = texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  return CLAVES.find(([clave]) => t.includes(clave))?.[1] ?? null;
}

export const TODAS_LAS_ARMADURAS = Object.keys(ARMADURAS) as Armadura[];
const datosDe = (a: Armadura): DatosArmadura => ARMADURAS[a];
export const nombreArmadura = (a: Armadura) => datosDe(a).nombre;
export const pesoArmadura = (a: Armadura) => datosDe(a).peso;

const plano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Si esa cosa que lleva es un escudo para ponerse. */
export const esEscudo = (cosa: string) => /\bescudo\b(?! de armas| heraldico)|\bshield\b/.test(plano(cosa));
/** La armadura que es esa cosa que lleva: una bolsa de cuero no es una armadura de cuero. null si no es ninguna. */
export function armaduraEn(cosa: string): Armadura | null {
  const t = plano(cosa);
  const a = esEscudo(cosa) ? null : reconocerArmadura(cosa);
  return a &&
    /armadura|armor|semiplacas|coraza|breastplate|\bcota\b|camisote|tachonad|studded|\bmail\b|\bplate\b/.test(
      t,
    )
    ? a
    : null;
}

export const esRuidosa = (a: Armadura) => !!datosDe(a).ruidosa;
/** La Fuerza que pide para moverse sin perder velocidad (0: cualquiera). */
export const fuerzaQuePide = (a: Armadura) => datosDe(a).fuerza ?? 0;

/** CA con armadura (o sin ella: 10 + Destreza) y escudo (+2). */
export function claseArmadura(a: { armadura: Armadura | null; modDes: number; escudo: boolean }): number {
  const base = a.armadura ? ARMADURAS[a.armadura].base : 10;
  const des = a.armadura ? Math.min(a.modDes, ARMADURAS[a.armadura].maxDes) : a.modDes;
  return base + des + (a.escudo ? 2 : 0);
}
