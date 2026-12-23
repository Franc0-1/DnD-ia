import type { Arma } from "./armas";

// Lo que gasta cada arma a distancia. La cuenta va en el texto de lo que lleva: "Arco largo (20 flechas)".

const clave = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Lo que se gasta de a uno. `monton`: cuántos trae si no dice (20). `paquetes`: los que lo traen, y cuántos. */
export interface Municion {
  nombre: string;
  patron: string;
  monton?: number;
  /** Cómo se cuenta, si no es la cosa entera: "Útiles de sanador (9 usos)". */
  unidad?: string;
  paquetes?: [RegExp, number][];
}

const MUNICION: [RegExp, Municion][] = [
  [/^Arco/, { nombre: "flechas", patron: "flechas?|arrows?" }],
  [/^Ballesta/, { nombre: "virotes", patron: "virotes?|saetas?|bolts?" }],
  [/^Honda/, { nombre: "balas de honda", patron: "balas?(?: de honda)?|piedras?(?: de honda)?|bullets?" }],
  [/^Cerbatana/, { nombre: "agujas de cerbatana", patron: "agujas?(?: de cerbatana)?|needles?" }],
];

export const MUNICIONES = MUNICION.map(([, m]) => m);

/** Qué munición gasta; null si no gasta (los dardos se tiran ellos mismos). */
export const municionDe = (arma: Pick<Arma, "nombre"> | null | undefined) =>
  MUNICION.find(([re]) => re.test(arma?.nombre ?? ""))?.[1] ?? null;

export const ANTORCHAS: Municion = {
  nombre: "antorchas",
  patron: "antorchas?|torch(?:es)?",
  monton: 1,
  paquetes: [[/paquete de (explorador|mazmorra)/, 10]],
};
export const VELAS: Municion = {
  nombre: "velas",
  patron: "velas?|candles?",
  monton: 1,
  paquetes: [
    [/paquete de sacerdote/, 10],
    [/paquete de (ladr|artista)/, 5],
  ],
};
/** Cada frasco le dura seis horas a una linterna. */
export const ACEITE: Municion = {
  nombre: "frascos de aceite",
  patron: "(?:frascos? de )?aceite(?: \\(frasco\\)| para lamparas?)?|oil(?: flasks?)?|flasks? of oil",
  monton: 1,
  paquetes: [[/paquete de (ladr|diplom)/, 2]],
};
export const UTILES_DE_SANADOR: Municion = {
  nombre: "útiles de sanador",
  patron: "(?:utiles|kit|botiquin) (?:de|del) (?:sanador|curandero|curacion)|healer'?s kit",
  monton: 10,
  unidad: "usos",
};

/** Dónde dice cuántas tiene: "20 flechas", "Flechas (20)", "Flechas x20" o "Flechas" (sin número: un montón). */
function leer(texto: string, m: Municion) {
  const t = clave(texto);
  // "flecha +1" o "flechas de plata" son otra cosa, que se gasta aparte.
  const antes = new RegExp(`(\\d+) (?:${m.patron})\\b`).exec(t);
  const despues = new RegExp(
    `\\b(?:${m.patron})\\b\\s*(?:\\(\\s*x?\\s*(\\d+)\\s*(?:${m.unidad ?? ""})\\s*\\)|x\\s*(\\d+))`,
  ).exec(t);
  const n = antes?.[1] ?? despues?.[1] ?? despues?.[2];
  if (n !== undefined) return Number(n);
  return new RegExp(`^(?:una? )?(?:${m.patron})$`).test(t) ? (m.monton ?? 20) : null;
}

/** La munición que tiene en su equipo: cuánta y en qué línea; null si no figura ninguna. */
export function municionEn(equipo: readonly string[], m: Municion) {
  const lineas = equipo.flatMap((x, i) => {
    const n = leer(x, m);
    return n === null ? [] : [{ i, n }];
  });
  if (!lineas.length) return null;
  return { total: lineas.reduce((s, x) => s + x.n, 0), linea: lineas.find((x) => x.n > 0) ?? lineas[0]! };
}

/** El equipo con `cambio` municiones más o menos (en la primera línea que las tiene; si no hay, una nueva). */
export function cambiarMunicion(equipo: readonly string[], m: Municion, cambio: number): string[] {
  const hay = municionEn(equipo, m);
  const nueva = `${m.nombre[0]!.toUpperCase()}${m.nombre.slice(1)}`;
  if (!hay) return [...equipo, `${nueva} (${Math.max(0, cambio)})`];
  const n = Math.max(0, hay.linea.n + cambio);
  return equipo.map((x, i) =>
    i !== hay.linea.i
      ? x
      : /\d/.test(x)
        ? x.replace(/\d+/, String(n))
        : `${x} (${n}${m.unidad ? ` ${m.unidad}` : ""})`,
  );
}

/** Lo que trae de eso una línea que es un paquete y todavía no se abrió para sacarlo; 0 si no trae. */
const enElPaquete = (linea: string, m: Municion) =>
  clave(linea).includes(`(sin ${clave(m.nombre)})`)
    ? 0
    : (m.paquetes?.find(([re]) => re.test(clave(linea)))?.[1] ?? 0);

/**
 * El equipo después de gastar uno; si no tiene sueltos, abre el paquete que los trae y los anota aparte. null si no
 * le queda ninguno.
 */
export function gastarUno(
  equipo: readonly string[],
  m: Municion,
): { equipo: string[]; quedan: number } | null {
  const enPaquetes = equipo.reduce((s, x) => s + enElPaquete(x, m), 0);
  const sueltas = equipo.map((x) => (enElPaquete(x, m) ? "" : x));
  const hay = municionEn(sueltas, m);
  if (hay && hay.linea.n > 0) {
    const nuevo = cambiarMunicion(sueltas, m, -1).map((x, i) => (sueltas[i] === "" ? equipo[i]! : x));
    // La última: se va la línea, si no dice nada más.
    const sola = new RegExp(`^(?:una? |\\d+ )?(?:${m.patron})(?:\\s*\\(.*\\)|\\s*x\\s*\\d+)?$`);
    const seVa = hay.linea.n === 1 && sola.test(clave(equipo[hay.linea.i]!));
    return {
      equipo: seVa ? nuevo.filter((_, i) => i !== hay.linea.i) : nuevo,
      quedan: hay.total - 1 + enPaquetes,
    };
  }
  const i = equipo.findIndex((x) => enElPaquete(x, m) > 0);
  if (i < 0) return null;
  const quedan = enElPaquete(equipo[i]!, m) - 1;
  const abierto = equipo.map((x, j) =>
    j === i ? x.replace(/^[^(]*?(?=\s*(?:\(|$))/, (p) => `${p} (sin ${m.nombre})`) : x,
  );
  return { equipo: quedan ? cambiarMunicion(abierto, m, quedan) : abierto, quedan: enPaquetes - 1 };
}
