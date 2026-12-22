import { crearRng } from "./azar";

/**
 * El mapa del mundo: lugares unidos por caminos sobre un terreno de baldosas (las de Tiny Town, de Kenney, 16×16).
 * Todo sale de la semilla y de los lugares: el mismo mundo se dibuja igual en todas las pantallas.
 */

export const ANCHO_MUNDO = 30;
export const ALTO_MUNDO = 18;
/** Ni muy pegados (se tapan los nombres) ni tan lejos que el mapa quede vacío. */
const SEPARACION = 3;

export const TIPOS_LUGAR = [
  "pueblo",
  "ciudad",
  "castillo",
  "torre",
  "templo",
  "ruinas",
  "cueva",
  "mazmorra",
  "campamento",
  "puerto",
  "mina",
  "claro",
] as const;
export type TipoLugar = (typeof TIPOS_LUGAR)[number];

export const BIOMAS = ["llanura", "bosque", "otonal", "rocoso", "costa", "pantano"] as const;
export type Bioma = (typeof BIOMAS)[number];

export type Punto = { x: number; y: number };

export const NIEBLA = -1;
export const AGUA = -2;
/** Un adorno que no está en la hoja: se pinta. */
export const MONTANIA = -3;

const ADORNOS: Record<Bioma, { densidad: number; baldosas: number[] }> = {
  llanura: { densidad: 0.06, baldosas: [5, 17, 16] },
  bosque: { densidad: 0.5, baldosas: [16, 4, 28, 16] },
  otonal: { densidad: 0.45, baldosas: [15, 27, 3] },
  rocoso: { densidad: 0.3, baldosas: [43, MONTANIA, MONTANIA, 4] },
  costa: { densidad: 0.05, baldosas: [5, 17] },
  pantano: { densidad: 0.3, baldosas: [29, 17, 5, 28] },
};
const ICONO_LUGAR: Record<TipoLugar, number> = {
  pueblo: 67,
  ciudad: 63,
  castillo: 125,
  torre: 103,
  templo: 89,
  ruinas: 126,
  cueva: 113,
  mazmorra: 112,
  campamento: 92,
  puerto: 104,
  mina: 115,
  claro: 16,
};
/**
 * Qué baldosa es cada cosa, por su índice en la hoja (de izquierda a derecha y de arriba abajo). Para cambiar de
 * dibujos alcanza con cambiar esto: el agua, los caminos, los puentes y las montañas se pintan sin la hoja.
 */
export const MAP_ASSETS = {
  hoja: "/pixel/tiny-town.png",
  lado: 16,
  columnas: 12,
  filas: 11,
  pasto: [0, 0, 0, 1, 2],
  adornos: ADORNOS,
  lugares: ICONO_LUGAR,
};

const distancia = (a: Punto, b: Punto) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** Acomoda los lugares pedidos dentro del mapa y separados entre sí (corre al que cae encima de otro). */
export function ubicarLugares(pedidos: Punto[]): Punto[] {
  const puestos: Punto[] = [];
  for (const p of pedidos) puestos.push(lugarLibre(p, puestos));
  return puestos;
}

/** La casilla libre más cercana a `p`, lejos de los demás. */
export function lugarLibre(p: Punto, ocupados: Punto[]): Punto {
  const base = {
    x: Math.min(ANCHO_MUNDO - 2, Math.max(1, Math.round(p.x))),
    y: Math.min(ALTO_MUNDO - 2, Math.max(1, Math.round(p.y))),
  };
  for (let r = 0; r < Math.max(ANCHO_MUNDO, ALTO_MUNDO); r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const c = { x: base.x + dx, y: base.y + dy };
        if (c.x < 1 || c.y < 1 || c.x > ANCHO_MUNDO - 2 || c.y > ALTO_MUNDO - 2) continue;
        if (ocupados.every((o) => distancia(o, c) >= SEPARACION)) return c;
      }
  return base; // shortcut: con el mapa lleno se superpone; alcanza para ~40 lugares, agrandar el mapa si se juntan más
}

/** Los caminos que faltan para que se pueda llegar a todos lados: une cada grupo suelto con su lugar más cercano. */
export function conectar(lugares: Punto[], caminos: [number, number][]): [number, number][] {
  const grupo = lugares.map((_, i) => i);
  const raiz = (i: number): number => (grupo[i] === i ? i : (grupo[i] = raiz(grupo[i]!)));
  for (const [a, b] of caminos) grupo[raiz(a)] = raiz(b);
  const nuevos: [number, number][] = [];
  for (;;) {
    const sueltos = lugares.map((_, i) => i).filter((i) => raiz(i) !== raiz(0));
    if (sueltos.length === 0) return nuevos;
    let mejor: [number, number] | null = null;
    for (const i of sueltos)
      for (const j of lugares.keys())
        if (
          raiz(j) === raiz(0) &&
          (!mejor || distancia(lugares[i]!, lugares[j]!) < distancia(lugares[mejor[0]]!, lugares[mejor[1]]!))
        )
          mejor = [i, j];
    nuevos.push(mejor!);
    grupo[raiz(mejor![0])] = raiz(mejor![1]);
  }
}

/** Las casillas de un camino entre dos lugares, de a un paso recto (sin diagonales, como un sendero). */
export function trazarCamino(a: Punto, b: Punto): Punto[] {
  const puntos: Punto[] = [{ ...a }];
  let { x, y } = a;
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  while (x !== b.x || y !== b.y) {
    // Avanza por el eje en el que está más atrasado respecto de la recta.
    const hechoX = dx ? Math.abs(x - a.x) / dx : 1;
    const hechoY = dy ? Math.abs(y - a.y) / dy : 1;
    if (x !== b.x && (hechoX <= hechoY || y === b.y)) x += Math.sign(b.x - a.x);
    else y += Math.sign(b.y - a.y);
    puntos.push({ x, y });
  }
  return puntos;
}

export interface LugarDelMapa extends Punto {
  bioma: Bioma;
  tipo: TipoLugar;
}

/**
 * Las baldosas del mapa entero: `suelo` (pasto o agua) y `adorno` (árbol, roca, el lugar; -1 si nada), fila por
 * fila. El bioma de cada casilla es el del lugar más cercano. Los caminos solo despejan los adornos: los pinta la
 * pantalla con los que el grupo conoce, y donde cruzan agua, un puente.
 */
export function terreno(semilla: number, lugares: LugarDelMapa[], caminos: [number, number][]) {
  const { pasto, adornos } = MAP_ASSETS;
  const rng = crearRng(semilla);
  const n = ANCHO_MUNDO * ALTO_MUNDO;
  const suelo: number[] = new Array(n);
  const adorno: number[] = new Array(n).fill(-1);
  const enCamino = new Set<number>();
  for (const [a, b] of caminos)
    for (const p of trazarCamino(lugares[a]!, lugares[b]!)) enCamino.add(p.y * ANCHO_MUNDO + p.x);
  for (let i = 0; i < n; i++) {
    const c = { x: i % ANCHO_MUNDO, y: Math.floor(i / ANCHO_MUNDO) };
    const azarPasto = rng();
    const azarAdorno = rng();
    const azarCual = rng();
    suelo[i] = pasto[Math.floor(azarPasto * pasto.length)]!;
    const cerca = lugares.reduce<LugarDelMapa | null>(
      (m, l) => (!m || distancia(l, c) < distancia(m, c) ? l : m),
      null,
    );
    if (!cerca) continue;
    const d = distancia(cerca, c);
    if (cerca.bioma === "costa" && d >= 3) {
      suelo[i] = AGUA;
      continue;
    }
    const { densidad, baldosas } = adornos[cerca.bioma];
    // Alrededor de cada lugar queda un claro, para que se vea.
    if (d > 1 && !enCamino.has(i) && azarAdorno < densidad)
      adorno[i] = baldosas[Math.floor(azarCual * baldosas.length)]!;
  }
  for (const l of lugares) adorno[l.y * ANCHO_MUNDO + l.x] = MAP_ASSETS.lugares[l.tipo];
  return { suelo, adorno };
}

/** Lo que ve el grupo: alrededor de los lugares visitados, los caminos que salen de ellos y lo que tienen a la vista. */
export function visible(visitados: Punto[], caminosVistos: Punto[][]): boolean[] {
  const ve = new Array<boolean>(ANCHO_MUNDO * ALTO_MUNDO).fill(false);
  const marcar = (p: Punto, radio: number) => {
    for (let y = p.y - radio; y <= p.y + radio; y++)
      for (let x = p.x - radio; x <= p.x + radio; x++)
        if (
          x >= 0 &&
          y >= 0 &&
          x < ANCHO_MUNDO &&
          y < ALTO_MUNDO &&
          Math.hypot(x - p.x, y - p.y) <= radio + 0.5
        )
          ve[y * ANCHO_MUNDO + x] = true;
  };
  for (const v of visitados) marcar(v, 3);
  for (const c of caminosVistos) for (const p of c) marcar(p, 1);
  return ve;
}
