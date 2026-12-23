import { crearRng, entero, ErrorReglas, type Rng } from "./azar";

// El combate en una grilla de casillas de 5 pies (1,5 m). Una diagonal cuesta lo mismo que una recta (SRD 5.1).

export interface Casilla {
  x: number;
  y: number;
}

export const PIES_POR_CASILLA = 5;
/** El tamaño del llano (el mapa sin paredes); los generados son más grandes. */
export const GRILLA = { ancho: 12, alto: 8 } as const;
const GENERADO = { ancho: 16, alto: 12 } as const;

export const TIPOS_MAPA = ["llano", "mazmorra", "cueva", "bosque"] as const;
export type TipoMapa = (typeof TIPOS_MAPA)[number];

/**
 * El terreno del combate: una fila de texto por fila de la grilla. "#" es lo que no se pisa ni deja ver
 * (pared, roca o árbol, según el tipo), "~" terreno difícil (escombros, maleza: cuesta el doble) y "." es piso.
 */
export interface Mapa {
  tipo: TipoMapa;
  filas: string[];
}

/** Qué es un "#" en cada tipo de mapa, para los mensajes y el panel. */
export const OBSTACULO: Record<TipoMapa, string> = {
  llano: "una pared",
  mazmorra: "una pared",
  cueva: "roca",
  bosque: "un árbol",
};

export const PARED = "#";
export const DIFICIL = "~";

/** Qué es un "~" en cada tipo de mapa. */
export const TERRENO_DIFICIL: Record<TipoMapa, string> = {
  llano: "terreno difícil",
  mazmorra: "escombros",
  cueva: "piedras sueltas",
  bosque: "maleza",
};

export const mapaLlano = (): Mapa => ({
  tipo: "llano",
  filas: Array.from({ length: GRILLA.alto }, () => ".".repeat(GRILLA.ancho)),
});

export const tamanio = (m: Mapa) => ({ ancho: m.filas[0]!.length, alto: m.filas.length });

export const distanciaPies = (a: Casilla, b: Casilla) =>
  PIES_POR_CASILLA * Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** "C4": la columna en letra y la fila desde 1, como en una planilla. */
export const nombreCasilla = (c: Casilla) => `${LETRAS[c.x]}${c.y + 1}`;

const misma = (a: Casilla, b: Casilla) => a.x === b.x && a.y === b.y;
const dentro = (c: Casilla, m: Mapa) =>
  Number.isInteger(c.x) &&
  Number.isInteger(c.y) &&
  c.x >= 0 &&
  c.y >= 0 &&
  c.y < m.filas.length &&
  c.x < m.filas[0]!.length;
export const esPared = (m: Mapa, c: Casilla) => m.filas[c.y]![c.x] === PARED;
/**
 * Las otras criaturas que hay en el camino: por la casilla de un enemigo no se pasa (`cerradas`), y por la de un
 * aliado o de alguien dos tamaños más grande o más chico, sí, como si fuera terreno difícil (`lentas`).
 */
export interface Gente {
  cerradas: readonly Casilla[];
  lentas: readonly Casilla[];
  /** Donde cada pie cuesta cuatro (la maleza de un conjuro). */
  trabadas?: readonly Casilla[];
}
/** Lo que cuesta entrar a esa casilla: el doble en terreno difícil o pasando entre otros. */
const costoDeEntrar = (m: Mapa, c: Casilla, gente?: Gente) =>
  gente?.cerradas.some((o) => misma(o, c))
    ? Infinity
    : gente?.trabadas?.some((o) => misma(o, c))
      ? 4 * PIES_POR_CASILLA
      : m.filas[c.y]![c.x] === DIFICIL || gente?.lentas.some((o) => misma(o, c))
        ? 2 * PIES_POR_CASILLA
        : PIES_POR_CASILLA;
const indice = (m: Mapa, c: Casilla) => c.y * m.filas[0]!.length + c.x;

const VECINOS = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ dx, dy }))).filter((v) => v.dx || v.dy);

/**
 * Cuántos pies cuesta llegar a pie desde `desde` a cada casilla (por índice; Infinity si no hay camino),
 * rodeando las paredes y, si se pasa `gente`, a los enemigos; el terreno difícil cuesta el doble. Los ataques de
 * oportunidad los resuelve el combate al caminar.
 */
export function recorrido(m: Mapa, desde: Casilla, gente?: Gente): number[] {
  const { ancho, alto } = tamanio(m);
  const pies = Array<number>(ancho * alto).fill(Infinity);
  const hecho = Array<boolean>(ancho * alto).fill(false);
  pies[indice(m, desde)] = 0;
  // Dijkstra sin cola de prioridad: la grilla tiene menos de 200 casillas.
  for (;;) {
    let i = -1;
    for (let k = 0; k < pies.length; k++)
      if (!hecho[k] && pies[k]! < Infinity && (i < 0 || pies[k]! < pies[i]!)) i = k;
    if (i < 0) return pies;
    hecho[i] = true;
    const c = { x: i % ancho, y: Math.floor(i / ancho) };
    for (const { dx, dy } of VECINOS) {
      const v = { x: c.x + dx, y: c.y + dy };
      if (!dentro(v, m) || esPared(m, v)) continue;
      const d = pies[i]! + costoDeEntrar(m, v, gente);
      if (d < pies[indice(m, v)]!) pies[indice(m, v)] = d;
    }
  }
}

/**
 * Las casillas que pisa por el camino más corto de `desde` a `hasta`, empezando por `desde` y sin `hasta`
 * (vacío si no hay camino). Entre caminos igual de cortos, prefiere los pasos rectos.
 */
export function camino(m: Mapa, desde: Casilla, hasta: Casilla, gente?: Gente): Casilla[] {
  const pies = recorrido(m, desde, gente);
  if (pies[indice(m, hasta)] === Infinity) return [];
  const pasos: Casilla[] = [];
  // De atrás para adelante: cada paso va a un vecino desde el que se llega pagando lo que cuesta entrar.
  for (let c = hasta; !misma(c, desde);) {
    const antes = VECINOS.map(({ dx, dy }) => ({ x: c.x + dx, y: c.y + dy }))
      .filter((v) => dentro(v, m) && pies[indice(m, v)] === pies[indice(m, c)]! - costoDeEntrar(m, c, gente))
      .sort(
        (a, b) => Math.abs(a.x - c.x) + Math.abs(a.y - c.y) - (Math.abs(b.x - c.x) + Math.abs(b.y - c.y)),
      )[0]!;
    pasos.unshift(antes);
    c = antes;
  }
  return pasos;
}

/** Valida un movimiento y devuelve cuántos pies cuesta (por el camino más corto, rodeando paredes). */
export function validarMovimiento(m: {
  desde: Casilla;
  hasta: Casilla;
  /** Los pies de movimiento que le quedan en este turno. */
  restantes: number;
  ocupadas: readonly Casilla[];
  mapa: Mapa;
  gente?: Gente;
}): number {
  if (!dentro(m.hasta, m.mapa)) throw new ErrorReglas("Esa casilla está fuera del mapa.");
  const nombre = nombreCasilla(m.hasta);
  if (esPared(m.mapa, m.hasta))
    throw new ErrorReglas(`En ${nombre} hay ${OBSTACULO[m.mapa.tipo]}: no se puede pisar.`);
  if (m.ocupadas.some((o) => misma(o, m.hasta))) throw new ErrorReglas(`${nombre} está ocupada.`);
  if (misma(m.desde, m.hasta)) throw new ErrorReglas("Ya está en esa casilla.");
  const costo = recorrido(m.mapa, m.desde, m.gente)[indice(m.mapa, m.hasta)]!;
  if (costo === Infinity) throw new ErrorReglas(`No hay camino hasta ${nombre}.`);
  if (costo > m.restantes)
    throw new ErrorReglas(
      `${nombre} queda a ${costo} pies y le ${m.restantes === 1 ? "queda" : "quedan"} ${m.restantes} de movimiento en este turno.`,
    );
  return costo;
}

/** Las casillas libres a las que llega con los pies que le quedan (para marcarlas en el mapa). */
export function alcanzables(
  desde: Casilla,
  restantes: number,
  ocupadas: readonly Casilla[],
  mapa: Mapa,
  gente?: Gente,
) {
  const pies = recorrido(mapa, desde, gente);
  const { ancho, alto } = tamanio(mapa);
  const r: Casilla[] = [];
  for (let y = 0; y < alto; y++)
    for (let x = 0; x < ancho; x++) {
      const d = pies[y * ancho + x]!;
      if (d > 0 && d <= restantes && !ocupadas.some((o) => misma(o, { x, y }))) r.push({ x, y });
    }
  return r;
}

/** Hasta dónde se acerca al objetivo con `pies`: la casilla libre más cerca de él a pie (la de menos recorrido si empatan). */
export function pasoHacia(
  desde: Casilla,
  objetivo: Casilla,
  pies: number,
  ocupadas: readonly Casilla[],
  mapa: Mapa,
  gente?: Gente,
): Casilla {
  const hastaAca = recorrido(mapa, desde, gente);
  // Si los demás le tapan el paso, igual se arrima por donde pasaría sin ellos.
  const rodeando = recorrido(mapa, objetivo, gente);
  const hastaObjetivo = rodeando[indice(mapa, desde)] === Infinity ? recorrido(mapa, objetivo) : rodeando;
  // Más cerca del objetivo; si empatan, menos recorrido; y si no, en línea recta (se ve más natural).
  const recta = (c: Casilla) => (c.x - objetivo.x) ** 2 + (c.y - objetivo.y) ** 2;
  const clave = (c: Casilla) => [hastaObjetivo[indice(mapa, c)]!, hastaAca[indice(mapa, c)]!, recta(c)];
  let mejor = { c: desde, k: clave(desde) };
  for (const c of alcanzables(desde, pies, ocupadas, mapa, gente)) {
    const k = clave(c);
    const i = k.findIndex((v, n) => v !== mejor.k[n]);
    if (i >= 0 && k[i]! < mejor.k[i]!) mejor = { c, k };
  }
  return mejor.c;
}

/** Si desde `a` se ve `b`: ninguna casilla entre las dos (en línea recta, Bresenham) es pared. */
export function lineaDeVision(m: Mapa, a: Casilla, b: Casilla): boolean {
  const dx = Math.abs(b.x - a.x);
  const dy = -Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1;
  const sy = a.y < b.y ? 1 : -1;
  let { x, y } = a;
  let err = dx + dy;
  for (;;) {
    if (x === b.x && y === b.y) return true;
    if ((x !== a.x || y !== a.y) && esPared(m, { x, y })) return false;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

export type FormaDeArea = "cono" | "linea" | "esfera";

/**
 * Si `c` queda dentro del área. El cono y la línea salen de `origen` (que queda afuera) hacia `hacia`, con `pies` de
 * largo; la esfera tiene su centro en `hacia` y `pies` de radio. No mira paredes.
 */
export function enArea(
  forma: FormaDeArea,
  pies: number,
  origen: Casilla,
  hacia: Casilla,
  c: Casilla,
): boolean {
  if (forma === "esfera") return distanciaPies(hacia, c) <= pies;
  const v = { x: hacia.x - origen.x, y: hacia.y - origen.y };
  const u = { x: c.x - origen.x, y: c.y - origen.y };
  const largo = Math.hypot(v.x, v.y);
  const adelante = (u.x * v.x + u.y * v.y) / largo;
  if (!largo || distanciaPies(origen, c) > pies || adelante <= 0) return false;
  const alCostado = Math.abs(u.x * v.y - u.y * v.x) / largo;
  // El cono es tan ancho como largo a cada distancia; la línea, de una casilla.
  return alCostado <= (forma === "cono" ? adelante / 2 : 0.5) + 1e-9;
}

/** Lo que suma a la CA cada cobertura. La total no se puede atacar. */
export const COBERTURA = { ninguna: 0, media: 2, tres_cuartos: 5 } as const;

/**
 * La cobertura del objetivo en `b` contra un ataque desde `a` (DMG): desde la esquina de su casilla que mejor
 * lo ve, el atacante traza líneas a las cuatro esquinas de la del objetivo. Si una o dos pasan por una pared,
 * media (+2); tres o cuatro, tres cuartos (+5). Una criatura en medio da media.
 */
export function cobertura(m: Mapa, a: Casilla, b: Casilla, criaturas: readonly Casilla[] = []): 0 | 2 | 5 {
  // Las esquinas, apenas hacia adentro: una línea que roza el borde de una pared no la cruza.
  const E = 0.02;
  const esquinas = (c: Casilla) =>
    [0, 1].flatMap((ex) => [0, 1].map((ey) => ({ x: c.x + (ex ? 1 - E : E), y: c.y + (ey ? 1 - E : E) })));
  const tapa = (desde: { x: number; y: number }, hasta: { x: number; y: number }) => {
    const pasos = Math.ceil(Math.hypot(hasta.x - desde.x, hasta.y - desde.y) * 20);
    let r: "pared" | "criatura" | null = null;
    for (let i = 1; i < pasos; i++) {
      const c = {
        x: Math.floor(desde.x + ((hasta.x - desde.x) * i) / pasos),
        y: Math.floor(desde.y + ((hasta.y - desde.y) * i) / pasos),
      };
      if (misma(c, a) || misma(c, b)) continue;
      if (esPared(m, c)) return "pared";
      if (criaturas.some((o) => misma(o, c))) r = "criatura";
    }
    return r;
  };
  let mejor: 0 | 2 | 5 = 5;
  for (const desde of esquinas(a)) {
    const lineas = esquinas(b).map((h) => tapa(desde, h));
    const paredes = lineas.filter((x) => x === "pared").length;
    const r = paredes >= 3 ? 5 : lineas.some(Boolean) ? 2 : 0;
    if (r < mejor) mejor = r;
  }
  return mejor;
}

/**
 * Lo que ve el grupo desde sus casillas, como texto de "0" y "1" (una letra por casilla, fila tras fila).
 * shortcut: sin luz ni visión en la oscuridad: se ve todo lo que no tapa una pared; sumarlo si hace falta.
 */
export function aLaVista(m: Mapa, desde: readonly Casilla[]): string {
  const { ancho, alto } = tamanio(m);
  let r = "";
  for (let y = 0; y < alto; y++)
    for (let x = 0; x < ancho; x++) r += desde.some((d) => lineaDeVision(m, d, { x, y })) ? "1" : "0";
  return r;
}

/** Suma lo que se ve ahora a lo que ya se exploró (mismo formato de "0" y "1"). */
export const explorar = (explorado: string | null, vista: string) =>
  [...vista].map((v, i) => (v === "1" || explorado?.[i] === "1" ? "1" : "0")).join("");

/**
 * Dónde arranca cada uno: los personajes a la izquierda y los enemigos a la derecha (en el llano, a 40 pies),
 * del centro hacia afuera y sin pisar paredes. Si no entran en sus columnas, siguen en las de al lado.
 */
export function ubicacionesIniciales(personajes: number, enemigos: number, m: Mapa) {
  const g = tamanio(m);
  const libres = m.filas
    .join("")
    .split("")
    .filter((c) => c !== PARED).length;
  if (personajes + enemigos > libres) throw new ErrorReglas("No entran todos en el mapa.");
  const filas = [...Array(g.alto).keys()].sort(
    (a, b) => Math.abs(a - (g.alto - 1) / 2) - Math.abs(b - (g.alto - 1) / 2) || a - b,
  );
  const ocupadas: Casilla[] = [];
  const colocar = (n: number, columnas: number[]) => {
    const r: Casilla[] = [];
    for (const x of columnas)
      for (const y of filas) {
        if (r.length === n) return r;
        if (!esPared(m, { x, y }) && !ocupadas.some((o) => misma(o, { x, y }))) r.push({ x, y });
      }
    return r;
  };
  const izquierda = [1, 0, ...[...Array(g.ancho).keys()].slice(2)];
  const pj = colocar(personajes, izquierda);
  ocupadas.push(...pj);
  const derecha = [g.ancho - 3, g.ancho - 2, g.ancho - 1, ...[...Array(g.ancho - 3).keys()].reverse()];
  return { personajes: pj, enemigos: colocar(enemigos, derecha) };
}

type Paredes = boolean[][];
const lleno = (pared: (x: number, y: number) => boolean): Paredes =>
  Array.from({ length: GENERADO.alto }, (_, y) =>
    Array.from({ length: GENERADO.ancho }, (_, x) => pared(x, y)),
  );
const borde = (x: number, y: number) =>
  x === 0 || y === 0 || x === GENERADO.ancho - 1 || y === GENERADO.alto - 1;

/** Salas rectangulares unidas por pasillos en L, de izquierda a derecha. */
function mazmorra(rng: Rng): Paredes {
  const p = lleno(() => true);
  const salas: { x: number; y: number; w: number; h: number }[] = [];
  for (let i = 0; i < 40 && salas.length < 5; i++) {
    const w = entero(rng, 3, 5);
    const h = entero(rng, 3, 4);
    const s = { w, h, x: entero(rng, 1, GENERADO.ancho - w - 1), y: entero(rng, 1, GENERADO.alto - h - 1) };
    const choca = salas.some(
      (o) => s.x <= o.x + o.w && o.x <= s.x + s.w && s.y <= o.y + o.h && o.y <= s.y + s.h,
    );
    if (!choca) salas.push(s);
  }
  salas.sort((a, b) => a.x - b.x);
  for (const s of salas)
    for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) p[y]![x] = false;
  const centro = (s: (typeof salas)[number]) => ({ x: s.x + (s.w >> 1), y: s.y + (s.h >> 1) });
  for (let i = 1; i < salas.length; i++) {
    const a = centro(salas[i - 1]!);
    const b = centro(salas[i]!);
    const codo = rng() < 0.5 ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
    for (const [d, h] of [
      [a, codo],
      [codo, b],
    ])
      for (let x = Math.min(d!.x, h!.x); x <= Math.max(d!.x, h!.x); x++)
        for (let y = Math.min(d!.y, h!.y); y <= Math.max(d!.y, h!.y); y++) p[y]![x] = false;
  }
  return p;
}

/** Autómata celular: 40% de roca al azar y 4 pasadas de "es roca si 5 de sus 9 casillas lo son". */
function cueva(rng: Rng): Paredes {
  let p = lleno((x, y) => borde(x, y) || rng() < 0.4);
  for (let paso = 0; paso < 4; paso++) {
    const antes = p;
    p = lleno((x, y) => {
      if (borde(x, y)) return true;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (antes[y + dy]![x + dx]) n++;
      return n >= 5;
    });
  }
  return p;
}

/** Claro con árboles sueltos. */
const bosque = (rng: Rng): Paredes => lleno(() => rng() < 0.18);

/** Deja solo la zona de piso más grande (las demás quedan tapadas), así todo el piso se conecta. */
function regionMayor(p: Paredes): Paredes {
  const zona = p.map((f) => f.map(() => -1));
  const tamanios: number[] = [];
  p.forEach((f, y0) =>
    f.forEach((pared, x0) => {
      if (pared || zona[y0]![x0]! >= 0) return;
      const id = tamanios.length;
      const cola = [{ x: x0, y: y0 }];
      zona[y0]![x0] = id;
      for (let i = 0; i < cola.length; i++)
        for (const { dx, dy } of VECINOS) {
          const v = { x: cola[i]!.x + dx, y: cola[i]!.y + dy };
          if (p[v.y]?.[v.x] === false && zona[v.y]![v.x] === -1) {
            zona[v.y]![v.x] = id;
            cola.push(v);
          }
        }
      tamanios.push(cola.length);
    }),
  );
  const mayor = tamanios.indexOf(Math.max(...tamanios));
  return p.map((f, y) => f.map((pared, x) => pared || zona[y]![x] !== mayor));
}

const GENERADORES = { mazmorra, cueva, bosque };

/** Un mapa nuevo del tipo pedido. Reintenta si queda poco piso (menos de un tercio). */
export function generarMapa(tipo: TipoMapa, rng: Rng): Mapa {
  if (tipo === "llano") return mapaLlano();
  let p: Paredes = [];
  for (let intento = 0; intento < 20; intento++) {
    p = regionMayor(GENERADORES[tipo](rng));
    if (p.flat().filter((x) => !x).length >= (GENERADO.ancho * GENERADO.alto) / 3) break;
  }
  // El terreno difícil sale de las paredes (no del dado del combate, así no cambia la iniciativa que sigue).
  let semilla = 7;
  p.flat().forEach((x, i) => {
    if (x) semilla = (semilla * 31 + i) >>> 0;
  });
  const azar = crearRng(semilla);
  const dificil = { mazmorra: 0.06, cueva: 0.12, bosque: 0.15 }[tipo];
  return {
    tipo,
    filas: p.map((f) => f.map((x) => (x ? PARED : azar() < dificil ? DIFICIL : ".")).join("")),
  };
}
