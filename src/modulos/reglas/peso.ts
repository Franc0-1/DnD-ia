import { racionesDelPaquete, racionesEn } from "./viaje";

// Lo que pesa lo que se carga (SRD 5.1), en libras. Palabras clave en castellano e inglés, de la más específica a la
// más general ("ballesta de mano" antes que "ballesta", "cuero tachonado" antes que "cuero").
const PESOS: [RegExp, number][] = [
  // Paquetes de equipo (con sus raciones y su odre lleno).
  [/paquete de explorador|explorer'?s pack/, 59],
  [/paquete de mazmorra|dungeoneer'?s pack/, 61.5],
  [/paquete de ladr|burglar'?s pack/, 44.5],
  [/paquete de diplomatico|diplomat'?s pack/, 39],
  [/paquete de artista|entertainer'?s pack/, 38],
  [/paquete de sacerdote|priest'?s pack/, 24],
  [/paquete de (erudito|estudioso)|scholar'?s pack/, 10],
  // Armaduras y escudo.
  [/tachonad|studded/, 13],
  [/acolchad|padded/, 8],
  [/camisote|chain shirt/, 20],
  [/escamas|scale mail/, 45],
  [/media armadura|half plate/, 40],
  [/coraza|breastplate/, 20],
  [/anillas|ring mail/, 40],
  [/cota de malla|chain mail/, 55],
  [/bandas|splint/, 60],
  [/placas|plate/, 65],
  [/armadura de pieles|hide armor/, 12],
  [/armadura de cuero|leather armor/, 10],
  [/escudo|shield/, 6],
  // Armas.
  [/ballesta de mano|hand crossbow/, 3],
  [/ballesta pesada|heavy crossbow/, 18],
  [/ballesta|crossbow/, 5],
  [/arco largo|longbow/, 2],
  [/\barco\b|shortbow/, 2],
  [/gran hacha|greataxe/, 7],
  [/hacha de mano|handaxe/, 2],
  [/hacha|battleaxe/, 4],
  [/gran ?espada|mandoble|greatsword/, 6],
  [/espada larga|longsword/, 3],
  [/espada corta|shortsword/, 2],
  [/estoque|rapier/, 2],
  [/cimitarra|scimitar/, 3],
  [/gran garrote|greatclub/, 10],
  [/garrote|club/, 2],
  [/daga|dagger/, 1],
  [/jabalina|javelin/, 2],
  [/martillo ligero|light hammer/, 2],
  [/martillo de guerra|warhammer/, 2],
  [/mazo|maul/, 10],
  [/maza|mace/, 4],
  [/lucero del alba|morningstar/, 4],
  [/baston|quarterstaff/, 4],
  [/hoz|sickle/, 2],
  [/lanza de caballeria|lance/, 6],
  [/pica|pike/, 18],
  [/lanza|spear/, 3],
  [/alabarda|halberd/, 6],
  [/guja|glaive/, 6],
  [/mangual|flail/, 2],
  [/tridente|trident/, 4],
  [/pico de guerra|war pick/, 2],
  [/latigo|whip/, 3],
  [/cerbatana|blowgun/, 1],
  [/\bred\b|\bnet\b/, 3],
  [/honda|sling/, 0],
  [/dardo|dart/, 0.25],
  // Munición: 20 flechas o virotes pesan 1 y 1,5 libras.
  [/flecha|arrow/, 0.05],
  [/virote|bolt/, 0.075],
  [/balas de honda|sling bullet/, 0.075],
  // Equipo de aventura.
  [/mochila|backpack/, 5],
  [/saco de dormir|petate|bedroll/, 7],
  [/cuerda de seda|silk rope/, 5],
  [/cuerda|rope/, 10],
  [/antorcha|torch/, 1],
  [/odre|waterskin/, 5],
  [/yesquero|tinderbox/, 1],
  [/linterna|lantern/, 2],
  [/aceite|oil/, 1],
  [/palanca|crowbar/, 5],
  [/martillo|hammer/, 3],
  [/piton|clavija/, 0.25],
  [/(utiles|kit) de sanador|healer'?s kit/, 3],
  [/simbolo sagrado|holy symbol|amuleto/, 1],
  [/bolsa de componentes|component pouch/, 2],
  [/foco arcano|orbe|arcane focus/, 3],
  [/\bvara\b|varita|\bwand\b|\brod\b/, 1],
  [/libro de conjuros|spellbook/, 3],
  [/herramientas de ladr|thieves'? tools/, 1],
  [/utensilios de cocina|mess kit/, 1],
  [/manta|blanket/, 3],
  [/\bvelas?\b|candle/, 0],
  [/libro|book/, 5],
  [/tienda de campa|tent/, 20],
  [/pala|shovel/, 5],
  [/cofre|chest/, 25],
  [/ropa fina|fine clothes/, 6],
  [/ropa de viaje|traveler'?s clothes/, 4],
  [/ropa comun|ropa|common clothes|clothes/, 3],
  [/disfraz|costume/, 4],
  [/laud|lute/, 2],
  [/flauta|flute/, 1],
  [/tambor|drum/, 3],
  [/pocion|potion|frasco|vial/, 0.5],
  [/fuego de alquimista|alchemist'?s fire|acido|acid/, 1],
  [/espejo|mirror/, 0.5],
  [/abrojos|caltrops/, 2],
  [/bolas de rodamiento|ball bearings/, 2],
  [/catalejo|spyglass/, 1],
  [/cadena|chain/, 10],
  [/grillete|manacles/, 6],
  [/garfio|grappling hook/, 4],
  [/escalera|ladder/, 25],
  [/pertiga|pole/, 7],
];

const sinTildes = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Cuántos hay en una línea: "4 jabalinas", "Jabalinas (4)", "Flechas x20"; 1 si no dice. */
function cantidadEn(t: string) {
  const n = /^(\d+)\s|\((?:x\s*)?(\d+)\)|\bx\s*(\d+)\b|\bcon (\d+)\b/.exec(t);
  return n ? Number(n[1] ?? n[2] ?? n[3] ?? n[4]) : 1;
}

/** Lo que pesa una línea del equipo, en libras; null si no se sabe qué es (no suma). */
export function pesoDe(linea: string): number | null {
  const t = sinTildes(linea);
  // Las raciones pesan 2 libras por día; un paquete que las trae pesa menos a medida que se comen.
  const raciones = racionesEn(linea);
  if (/raci/.test(t) && !/paquete/.test(t)) return raciones * 2;
  // "Arco corto (20 flechas)": el arma más su munición.
  const junto = /\((\d+ [^)]+)\)/.exec(t);
  if (junto) return (pesoDe(t.replace(junto[0], "")) ?? 0) + (pesoDe(junto[1]!) ?? 0);
  const peso = PESOS.find(([clave]) => clave.test(t))?.[1];
  if (peso === undefined) return null;
  // Las antorchas y el aceite que ya sacó del paquete están anotados aparte.
  const sacado = (/sin antorchas/.test(t) ? 10 : 0) + (/sin frascos de aceite/.test(t) ? 2 : 0);
  const traia = racionesDelPaquete(linea);
  if (traia) return peso - (traia - raciones) * 2 - sacado;
  if (sacado) return peso - sacado;
  return Math.round(peso * cantidadEn(t) * 100) / 100;
}

/** 50 monedas, de cualquier metal, pesan una libra. */
export const pesoMonedas = (monedas: number) => monedas / 50;

/**
 * Cuánto puede cargar (15 libras por punto de Fuerza) y cómo anda: con más que eso, puede arrastrarlo o empujarlo
 * hasta el doble, pero se mueve a 5 pies; con más, no se mueve.
 */
export function carga(fuerza: number, libras: number) {
  const capacidad = fuerza * 15;
  return {
    libras: Math.round(libras * 10) / 10,
    capacidad,
    velocidadMaxima: libras > capacidad * 2 ? 0 : libras > capacidad ? 5 : null,
  };
}

/** La velocidad con lo que carga: la suya, o 5 o 0 si va pasado de peso. */
export const velocidadConCarga = (velocidad: number, maxima: number | null) =>
  maxima === null ? velocidad : Math.min(velocidad, maxima);

/** La Fuerza con la que carga: con el Aspecto del Oso, el doble. */
export const fuerzaParaCargar = (fuerza: number, p: { rasgos?: readonly string[] | null }) =>
  fuerza * (p.rasgos?.includes("Aspecto: Oso") ? 2 : 1);

/**
 * Lo que carga un personaje: las líneas de su equipo, lo que recibió jugando (nombre y cantidad) y sus monedas.
 * `sinPeso`: lo que no se sabe cuánto pesa (no suma).
 */
export function cargaDe(
  fuerza: number,
  equipo: string[],
  objetos: { nombre: string; cantidad: number }[],
  monedas: number,
) {
  let libras = pesoMonedas(monedas);
  const sinPeso: string[] = [];
  for (const [linea, n] of [
    ...equipo.map((l) => [l, 1] as const),
    ...objetos.map((o) => [o.nombre, o.cantidad] as const),
  ]) {
    const p = pesoDe(linea);
    if (p === null) sinPeso.push(linea);
    else libras += p * n;
  }
  return { ...carga(fuerza, libras), sinPeso };
}

/** "carga 85/150 lb", con lo que le pasa si va pasado de peso. */
export const textoCarga = (c: ReturnType<typeof carga>) =>
  `carga ${c.libras}/${c.capacidad} lb${
    c.velocidadMaxima === 0
      ? " (demasiado: no se puede mover)"
      : c.velocidadMaxima
        ? " (pasado de peso: velocidad 5 pies)"
        : ""
  }`;
