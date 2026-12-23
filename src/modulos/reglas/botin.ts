import { entero, type Rng } from "./azar";
import { reconocerArma } from "./armas";
import { sabeUsarArma, type ConEquipo } from "./competencias";
import { tirar } from "./dados";
import { bonoCompetencia, modificador, type Atributo, type Ficha } from "./ficha";

// Botín al azar: monedas según el nivel del grupo y, a veces, un objeto mágico del SRD 5.1 (CC BY 4.0).
// Los efectos están resumidos con palabras propias. Los números (CA, salvaciones, armas, pociones) los aplica
// el sistema; lo que depende de la situación, el DM al narrar.

export type Rareza = "comun" | "poco_comun" | "raro" | "muy_raro";
export const NOMBRE_RAREZA: Record<Rareza, string> = {
  comun: "común",
  poco_comun: "poco común",
  raro: "raro",
  muy_raro: "muy raro",
};

/** Un arma mágica: con qué pega ("fino": el mejor entre Fuerza y Destreza) y cuánto suma al ataque y al daño. */
export interface ArmaMagica {
  dado: string;
  tipo: string;
  atributo: "fue" | "des" | "fino";
  magia: number;
}

/**
 * Lo que el sistema aplica solo mientras lo lleva: CA, salvaciones y pruebas se suman; un atributo fija un mínimo
 * (lo suma la función magia() de la base); un arma agrega su línea de ataque.
 */
export type Bonos = { ca?: number; salvaciones?: number; pruebas?: number; arma?: ArmaMagica } & Partial<
  Record<Atributo, number>
>;

export interface ObjetoMagico {
  nombre: string;
  tipo: "consumible" | "magico";
  rareza: Rareza;
  /** Para leer: qué hace. Lo que depende de la situación (ventaja al esconderse, cargas) lo aplica el DM. */
  efecto: string;
  bonos?: Bonos;
  /** Las pociones de curación: los dados que cura al tomarla. */
  cura?: string;
}

const m = (
  nombre: string,
  rareza: Rareza,
  efecto: string,
  extra: Pick<ObjetoMagico, "bonos" | "cura"> & { tipo?: ObjetoMagico["tipo"] } = {},
): ObjetoMagico => ({
  nombre,
  tipo: extra.tipo ?? "magico",
  rareza,
  efecto,
  bonos: extra.bonos,
  cura: extra.cura,
});
const pocion = { tipo: "consumible" } as const;
const arma = (dado: string, tipo: string, atributo: ArmaMagica["atributo"], magia: number) => ({
  bonos: { arma: { dado, tipo, atributo, magia } },
});

export const OBJETOS_MAGICOS: ObjetoMagico[] = [
  m("Poción de curación", "comun", "al tomarla recuperás 2d4+2 PV", { ...pocion, cura: "2d4+2" }),
  m(
    "Poción de trepar",
    "comun",
    "1 hora con velocidad de trepar igual a la de caminar y ventaja en Atletismo para trepar",
    pocion,
  ),
  m("Poción de curación mayor", "poco_comun", "al tomarla recuperás 4d4+4 PV", { ...pocion, cura: "4d4+4" }),
  m("Poción de respirar bajo el agua", "poco_comun", "1 hora respirando bajo el agua", pocion),
  m("Poción de fuerza de gigante de colina", "poco_comun", "1 hora con Fuerza 21", pocion),
  m(
    "Daga +1",
    "poco_comun",
    "+1 a las tiradas de ataque y de daño con ella",
    arma("1d4", "perforante", "fino", 1),
  ),
  m(
    "Espada larga +1",
    "poco_comun",
    "+1 a las tiradas de ataque y de daño con ella",
    arma("1d8", "cortante", "fue", 1),
  ),
  m(
    "Arco corto +1",
    "poco_comun",
    "+1 a las tiradas de ataque y de daño con él",
    arma("1d6", "perforante", "des", 1),
  ),
  m("Piedra de la suerte", "poco_comun", "+1 a las pruebas y a las tiradas de salvación (sintonía)", {
    bonos: { pruebas: 1, salvaciones: 1 },
  }),
  m("Capa de protección", "poco_comun", "+1 a la CA y a las tiradas de salvación (sintonía)", {
    bonos: { ca: 1, salvaciones: 1 },
  }),
  m("Capa élfica", "poco_comun", "ventaja en Sigilo para esconderse; cuesta verte (sintonía)"),
  m("Botas élficas", "poco_comun", "tus pasos no hacen ruido: ventaja en Sigilo para moverte en silencio"),
  m("Gafas de la noche", "poco_comun", "visión en la oscuridad a 60 pies (sintonía)"),
  m("Bolsa de contención", "poco_comun", "guarda hasta 250 kg en su interior y siempre pesa 7 kg"),
  m(
    "Guantes de nadar y trepar",
    "poco_comun",
    "velocidad de nadar y trepar igual a la de caminar y +5 a Atletismo para eso (sintonía)",
  ),
  m(
    "Yelmo de comprender idiomas",
    "poco_comun",
    "entendés cualquier idioma hablado o escrito mientras lo llevás",
  ),
  m(
    "Varita de proyectil mágico",
    "poco_comun",
    "7 cargas: cada una lanza Proyectil mágico; recupera 1d6+1 al amanecer",
  ),
  m("Poción de curación superior", "raro", "al tomarla recuperás 8d4+8 PV", { ...pocion, cura: "8d4+8" }),
  m(
    "Espada larga +2",
    "raro",
    "+2 a las tiradas de ataque y de daño con ella",
    arma("1d8", "cortante", "fue", 2),
  ),
  m(
    "Arco largo +2",
    "raro",
    "+2 a las tiradas de ataque y de daño con él",
    arma("1d8", "perforante", "des", 2),
  ),
  m("Anillo de protección", "raro", "+1 a la CA y a las tiradas de salvación (sintonía)", {
    bonos: { ca: 1, salvaciones: 1 },
  }),
  m(
    "Capa de desplazamiento",
    "raro",
    "los ataques contra vos tienen desventaja hasta que te pegan en ese turno (sintonía)",
  ),
  m("Anillo de resistencia al fuego", "raro", "la mitad de daño de fuego (sintonía)"),
  m("Amuleto de salud", "raro", "tu Constitución pasa a ser 19 (sintonía)", { bonos: { con: 19 } }),
  m(
    "Varita de bolas de fuego",
    "raro",
    "7 cargas: cada una lanza Bola de fuego (CD 15); recupera 1d6+1 al amanecer (sintonía de lanzador)",
  ),
  m("Poción de curación suprema", "muy_raro", "al tomarla recuperás 10d4+20 PV", {
    ...pocion,
    cura: "10d4+20",
  }),
  m(
    "Espada larga +3",
    "muy_raro",
    "+3 a las tiradas de ataque y de daño con ella",
    arma("1d8", "cortante", "fue", 3),
  ),
  m(
    "Anillo de regeneración",
    "muy_raro",
    "recuperás 1d6 PV cada 10 minutos mientras tengas al menos 1 (sintonía)",
  ),
  m("Cinturón de fuerza de gigante de fuego", "muy_raro", "tu Fuerza pasa a ser 25 (sintonía)", {
    bonos: { fue: 25 },
  }),
];

const clave = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** El objeto mágico de la tabla con ese nombre (sin importar tildes ni mayúsculas), si está. */
export const buscarObjetoMagico = (nombre: string) =>
  OBJETOS_MAGICOS.find((o) => clave(o.nombre) === clave(nombre));

/** Lo que se guarda de un objeto mágico. Los que piden sintonía no hacen nada hasta que su dueño se sintoniza. */
export const datosDeMagico = (o: ObjetoMagico) => ({
  efecto: o.efecto,
  bonos: o.bonos,
  cura: o.cura,
  ...(o.efecto.includes("(sintonía") && {
    sintonia: true,
    sintonia_de_lanzador: o.efecto.includes("(sintonía de lanzador"),
  }),
});
/** Con cuántos objetos mágicos se puede sintonizar cada uno. */
export const MAX_SINTONIAS = 3;

/** Precio de referencia por rareza, en piezas de oro (para vender: la mitad). */
export const PRECIO_RAREZA: Record<Rareza, number> = {
  comun: 50,
  poco_comun: 250,
  raro: 2500,
  muy_raro: 25000,
};

/**
 * La línea de ataque de un arma mágica, como las de la hoja: "Espada larga +1: +6, 1d8+4 cortante".
 * Si no sabe usar esa arma, no suma la competencia.
 */
export function lineaAtaqueMagico(nombre: string, a: ArmaMagica, f: Ficha, quien: ConEquipo): string {
  const arma = reconocerArma(nombre);
  const prof = !arma || sabeUsarArma(quien, arma) ? bonoCompetencia(f.nivel) : 0;
  const mod = (x: Atributo) => modificador(f.atributos[x]);
  const m = a.atributo === "fino" ? Math.max(mod("fue"), mod("des")) : mod(a.atributo);
  const s = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  const danio = m + a.magia;
  return `${nombre}: ${s(m + prof + a.magia)}, ${a.dado}${danio === 0 ? "" : s(danio)} ${a.tipo}`;
}

export type Importancia = "menor" | "normal" | "mayor";
const MONEDAS: Record<Importancia, string> = { menor: "1d6", normal: "3d6", mayor: "6d6" };
const PROBABILIDAD_MAGICO: Record<Importancia, number> = { menor: 0.05, normal: 0.25, mayor: 1 };

/** Probabilidad de cada rareza según el nivel del grupo (más nivel, objetos más raros). */
function rarezas(nivel: number): [Rareza, number][] {
  if (nivel <= 4)
    return [
      ["comun", 0.5],
      ["poco_comun", 0.45],
      ["raro", 0.05],
    ];
  if (nivel <= 10)
    return [
      ["comun", 0.15],
      ["poco_comun", 0.5],
      ["raro", 0.3],
      ["muy_raro", 0.05],
    ];
  if (nivel <= 16)
    return [
      ["poco_comun", 0.25],
      ["raro", 0.45],
      ["muy_raro", 0.3],
    ];
  return [
    ["raro", 0.3],
    ["muy_raro", 0.7],
  ];
}

/**
 * Tira el botín: piezas de oro (dados según la importancia, por el nivel) y, con cierta probabilidad
 * (siempre en uno mayor), un objeto mágico de una rareza acorde al nivel.
 */
export function tirarBotin(nivel: number, importancia: Importancia, rng: Rng) {
  const po = tirar(MONEDAS[importancia], rng).total * Math.max(1, nivel);
  if (rng() >= PROBABILIDAD_MAGICO[importancia]) return { po, objeto: null };
  let x = rng();
  const tabla = rarezas(nivel);
  const rareza = tabla.find(([, p]) => (x -= p) < 0)?.[0] ?? tabla.at(-1)![0];
  const opciones = OBJETOS_MAGICOS.filter((o) => o.rareza === rareza);
  return { po, objeto: opciones[entero(rng, 0, opciones.length - 1)]! };
}
