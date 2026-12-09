/** Armaduras del SRD 5.1: CA base y cuánto de Destreza se suma como máximo. */
const ARMADURAS = {
  acolchada: { base: 11, maxDes: Infinity },
  cuero: { base: 11, maxDes: Infinity },
  cuero_tachonado: { base: 12, maxDes: Infinity },
  pieles: { base: 12, maxDes: 2 },
  camisote_de_mallas: { base: 13, maxDes: 2 },
  cota_de_escamas: { base: 14, maxDes: 2 },
  coraza: { base: 14, maxDes: 2 },
  media_armadura: { base: 15, maxDes: 2 },
  cota_de_anillas: { base: 14, maxDes: 0 },
  cota_de_malla: { base: 16, maxDes: 0 },
  bandas: { base: 17, maxDes: 0 },
  placas: { base: 18, maxDes: 0 },
} as const;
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

/** CA con armadura (o sin ella: 10 + Destreza) y escudo (+2). */
export function claseArmadura(a: { armadura: Armadura | null; modDes: number; escudo: boolean }): number {
  const base = a.armadura ? ARMADURAS[a.armadura].base : 10;
  const des = a.armadura ? Math.min(a.modDes, ARMADURAS[a.armadura].maxDes) : a.modDes;
  return base + des + (a.escudo ? 2 : 0);
}
