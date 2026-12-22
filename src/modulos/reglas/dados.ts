import { ErrorReglas, entero, type Rng } from "./azar";

export type Modo = "normal" | "ventaja" | "desventaja";

export interface Expresion {
  grupos: { cantidad: number; caras: number }[];
  modificador: number;
}

export interface Tirada {
  total: number;
  dados: { caras: number; valor: number }[];
  modificador: number;
}

export interface TiradaD20 {
  /** Los d20 tirados: uno, o dos con ventaja o desventaja. */
  d20: number[];
  natural: number;
  total: number;
  natural20: boolean;
  natural1: boolean;
}

// La expresión puede venir de la IA: se limita para que no pida un millón de dados ni números absurdos.
const MAX_DADOS = 100;
const MAX_NUMERO = 1000;
const MAX_LARGO = 60;
const CARAS_VALIDAS = new Set([2, 3, 4, 6, 8, 10, 12, 20, 100]);
// Los dados solo se suman; los números pueden restar ("1d6-1"). Restar dados no existe en 5e.
const FORMA = /^(\d*d\d+|[+-]?\d+)(\+\d*d\d+|[+-]\d+)*$/;

/** Lee notación de dados: "2d6+3", "d20", "1d8+1d6-1". */
export function parsear(texto: string): Expresion {
  const limpio = texto.replace(/\s+/g, "").toLowerCase();
  if (limpio.length === 0 || limpio.length > MAX_LARGO || !FORMA.test(limpio)) {
    throw new ErrorReglas(`Expresión de dados inválida: "${texto}"`);
  }
  const grupos: Expresion["grupos"] = [];
  let modificador = 0;
  let totalDados = 0;
  for (const m of limpio.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)) {
    if (m[4] !== undefined) {
      const n = Number(m[4]);
      if (n > MAX_NUMERO) throw new ErrorReglas(`Número demasiado grande en "${texto}"`);
      modificador += m[1] === "-" ? -n : n;
      continue;
    }
    const cantidad = m[2] ? Number(m[2]) : 1;
    const caras = Number(m[3]);
    if (cantidad < 1 || !CARAS_VALIDAS.has(caras)) throw new ErrorReglas(`Dado inválido en "${texto}"`);
    totalDados += cantidad;
    if (totalDados > MAX_DADOS) throw new ErrorReglas(`Demasiados dados en "${texto}" (máximo ${MAX_DADOS})`);
    grupos.push({ cantidad, caras });
  }
  return { grupos, modificador };
}

/** Tira una expresión. Con `critico` se duplican los dados (no el modificador). */
export function tirar(expresion: string, rng: Rng, { critico = false } = {}): Tirada {
  const expr = parsear(expresion);
  const dados: Tirada["dados"] = [];
  for (const g of expr.grupos) {
    const cantidad = critico ? g.cantidad * 2 : g.cantidad;
    for (let i = 0; i < cantidad; i++) dados.push({ caras: g.caras, valor: entero(rng, 1, g.caras) });
  }
  const total = dados.reduce((s, d) => s + d.valor, 0) + expr.modificador;
  return { total, dados, modificador: expr.modificador };
}

/** Lo menos y lo más que puede dar una expresión (con `critico`, el doble de dados). Nunca menos de 0. */
export function rangoDeDados(expresion: string, critico = false): [number, number] {
  const { grupos, modificador } = parsear(expresion);
  const veces = critico ? 2 : 1;
  const suma = (f: (g: Expresion["grupos"][number]) => number) =>
    Math.max(
      0,
      grupos.reduce((n, g) => n + veces * f(g), modificador),
    );
  return [suma((g) => g.cantidad), suma((g) => g.cantidad * g.caras)];
}

/** Los d20 de una tirada, para dibujarlos: con ventaja o desventaja, el que no cuenta va descartado. */
export function dadosD20(d20: number[], natural: number) {
  const vale = d20.indexOf(natural);
  return d20.map((valor, i) => ({ caras: 20, valor, ...(i !== vale && { descartado: true }) }));
}

/**
 * Tira un d20 con modificador, aplicando ventaja o desventaja. `afortunado` (los medianos): un 1 se vuelve a tirar
 * una vez, y vale lo nuevo.
 */
export function tirarD20(modificador: number, modo: Modo, rng: Rng, afortunado = false): TiradaD20 {
  if (!Number.isInteger(modificador)) throw new ErrorReglas(`Modificador inválido: ${modificador}`);
  const d20 = modo === "normal" ? [entero(rng, 1, 20)] : [entero(rng, 1, 20), entero(rng, 1, 20)];
  if (afortunado && d20.includes(1)) d20[d20.indexOf(1)] = entero(rng, 1, 20);
  const natural = modo === "desventaja" ? Math.min(...d20) : Math.max(...d20);
  return { d20, natural, total: natural + modificador, natural20: natural === 20, natural1: natural === 1 };
}

/** Ventaja y desventaja juntas se cancelan, sin importar cuántas fuentes haya de cada una. */
export function combinarModos(...modos: Modo[]): Modo {
  const v = modos.includes("ventaja");
  const d = modos.includes("desventaja");
  return v === d ? "normal" : v ? "ventaja" : "desventaja";
}
