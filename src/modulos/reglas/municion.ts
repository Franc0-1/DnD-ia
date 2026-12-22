import type { Arma } from "./armas";

// Lo que gasta cada arma a distancia. La cuenta va en el texto de lo que lleva: "Arco largo (20 flechas)".

const clave = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const MUNICION: [RegExp, { nombre: string; patron: string }][] = [
  [/^Arco/, { nombre: "flechas", patron: "flechas?|arrows?" }],
  [/^Ballesta/, { nombre: "virotes", patron: "virotes?|saetas?|bolts?" }],
  [/^Honda/, { nombre: "balas de honda", patron: "balas?(?: de honda)?|piedras?(?: de honda)?|bullets?" }],
  [/^Cerbatana/, { nombre: "agujas de cerbatana", patron: "agujas?(?: de cerbatana)?|needles?" }],
];

export const MUNICIONES = MUNICION.map(([, m]) => m);

/** Qué munición gasta; null si no gasta (los dardos se tiran ellos mismos). */
export const municionDe = (arma: Pick<Arma, "nombre"> | null | undefined) =>
  MUNICION.find(([re]) => re.test(arma?.nombre ?? ""))?.[1] ?? null;
export type Municion = NonNullable<ReturnType<typeof municionDe>>;

/** Dónde dice cuántas tiene: "20 flechas", "Flechas (20)", "Flechas x20" o "Flechas" (sin número: un montón de 20). */
function leer(texto: string, m: Municion) {
  const t = clave(texto);
  // "flecha +1" o "flechas de plata" son otra cosa, que se gasta aparte.
  const antes = new RegExp(`(\\d+) (?:${m.patron})\\b`).exec(t);
  const despues = new RegExp(`\\b(?:${m.patron})\\b\\s*(?:\\(\\s*x?\\s*(\\d+)\\s*\\)|x\\s*(\\d+))`).exec(t);
  const n = antes?.[1] ?? despues?.[1] ?? despues?.[2];
  if (n !== undefined) return Number(n);
  return new RegExp(`^(?:${m.patron})$`).test(t) ? 20 : null;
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
    i !== hay.linea.i ? x : /\d/.test(x) ? x.replace(/\d+/, String(n)) : `${x} (${n})`,
  );
}
