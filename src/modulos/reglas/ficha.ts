import { ErrorReglas } from "./azar";

export const ATRIBUTOS = ["fue", "des", "con", "intel", "sab", "car"] as const;
export type Atributo = (typeof ATRIBUTOS)[number];

/** Cada habilidad y el atributo que usa. */
export const HABILIDADES = {
  acrobacias: "des",
  trato_animales: "sab",
  arcanos: "intel",
  atletismo: "fue",
  engano: "car",
  historia: "intel",
  perspicacia: "sab",
  intimidacion: "car",
  investigacion: "intel",
  medicina: "sab",
  naturaleza: "intel",
  percepcion: "sab",
  interpretacion: "car",
  persuasion: "car",
  religion: "intel",
  juego_de_manos: "des",
  sigilo: "des",
  supervivencia: "sab",
} as const satisfies Record<string, Atributo>;
export type Habilidad = keyof typeof HABILIDADES;

export const esAtributo = (s: string): s is Atributo => (ATRIBUTOS as readonly string[]).includes(s);
export const esHabilidad = (s: string): s is Habilidad => Object.hasOwn(HABILIDADES, s);

export interface Ficha {
  nivel: number;
  atributos: Record<Atributo, number>;
  salvacionesCompetentes: readonly Atributo[];
  habilidadesCompetentes: readonly Habilidad[];
  /** Pericia: el bono de competencia se suma dos veces. */
  pericias?: readonly Habilidad[];
  /** Lo que suman los objetos mágicos a las salvaciones y a las pruebas de atributo y habilidad. */
  bonoSalvaciones?: number;
  bonoPruebas?: number;
  /** Lo que suma a las pruebas de ese atributo en las que no es competente (Polivalente, Atleta extraordinario). */
  aMedias?: Partial<Record<Atributo, number>>;
}

export function modificador(puntuacion: number): number {
  if (!Number.isInteger(puntuacion) || puntuacion < 1 || puntuacion > 30) {
    throw new ErrorReglas(`Puntuación de atributo inválida: ${puntuacion} (va de 1 a 30)`);
  }
  return Math.floor((puntuacion - 10) / 2);
}

export function bonoCompetencia(nivel: number): number {
  if (!Number.isInteger(nivel) || nivel < 1 || nivel > 20) {
    throw new ErrorReglas(`Nivel inválido: ${nivel} (va de 1 a 20)`);
  }
  return 2 + Math.floor((nivel - 1) / 4);
}

/** XP mínima para cada nivel (SRD 5.1); el índice 0 es el nivel 1. */
export const XP_POR_NIVEL = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000,
  225000, 265000, 305000, 355000,
];

export function nivelPorXp(xp: number): number {
  if (!Number.isInteger(xp) || xp < 0) throw new ErrorReglas(`XP inválida: ${xp}`);
  return XP_POR_NIVEL.findLastIndex((min) => xp >= min) + 1;
}

/** Bono de ataque con un arma: atributo (fue cuerpo a cuerpo, des a distancia o sutil) + competencia. */
export function bonoAtaque(f: Ficha, atributo: Atributo, competente = true): number {
  return modificador(f.atributos[atributo]) + (competente ? bonoCompetencia(f.nivel) : 0);
}

/** CD de salvación de los conjuros: 8 + competencia + atributo de lanzamiento. */
export function cdConjuros(f: Ficha, atributo: Atributo): number {
  return 8 + bonoAtaque(f, atributo);
}

export function bonoSalvacion(f: Ficha, atributo: Atributo): number {
  const comp = f.salvacionesCompetentes.includes(atributo) ? bonoCompetencia(f.nivel) : 0;
  return modificador(f.atributos[atributo]) + comp + (f.bonoSalvaciones ?? 0);
}

export function bonoHabilidad(f: Ficha, habilidad: Habilidad): number {
  const veces = f.pericias?.includes(habilidad) ? 2 : f.habilidadesCompetentes.includes(habilidad) ? 1 : 0;
  return (
    modificador(f.atributos[HABILIDADES[habilidad]]) +
    (veces ? veces * bonoCompetencia(f.nivel) : (f.aMedias?.[HABILIDADES[habilidad]] ?? 0)) +
    (f.bonoPruebas ?? 0)
  );
}

export function percepcionPasiva(f: Ficha): number {
  return 10 + bonoHabilidad(f, "percepcion");
}

export function bonoIniciativa(f: Ficha): number {
  // La iniciativa es una prueba de Destreza.
  return modificador(f.atributos.des) + (f.aMedias?.des ?? 0);
}

/** Todos los números derivados de una ficha. Sirve para mostrarla y para revisar un PDF importado. */
export function calcularFicha(f: Ficha) {
  const porAtributo = <T>(fn: (a: Atributo) => T) =>
    Object.fromEntries(ATRIBUTOS.map((a) => [a, fn(a)])) as Record<Atributo, T>;
  return {
    bonoCompetencia: bonoCompetencia(f.nivel),
    modificadores: porAtributo((a) => modificador(f.atributos[a])),
    salvaciones: porAtributo((a) => bonoSalvacion(f, a)),
    habilidades: Object.fromEntries(
      (Object.keys(HABILIDADES) as Habilidad[]).map((h) => [h, bonoHabilidad(f, h)]),
    ) as Record<Habilidad, number>,
    percepcionPasiva: percepcionPasiva(f),
    iniciativa: bonoIniciativa(f),
  };
}
