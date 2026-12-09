import { claseArmadura, type Armadura } from "./armaduras";
import { ErrorReglas } from "./azar";
import { pvMaximos, type Clase } from "./clases";
import { ATRIBUTOS, esHabilidad, modificador, type Atributo, type Habilidad } from "./ficha";
import { NOMBRE_HABILIDAD } from "./textos";

/** Matriz estándar del SRD 5.1: cada número va a un atributo distinto. */
export const MATRIZ_ESTANDAR = [15, 14, 13, 12, 10, 8] as const;

/**
 * Razas del SRD 5.1 con la subraza del SRD donde la hay (alto elfo, enano de las colinas, mediano piesligeros,
 * gnomo de las rocas). El semielfo elige dos +1: acá van fijos a Destreza y Constitución.
 * shortcut: solo bonos, velocidad y competencias de habilidad; los demás rasgos raciales los narra el DM.
 */
export const RAZAS = {
  humano: {
    nombre: "Humano",
    bonos: { fue: 1, des: 1, con: 1, intel: 1, sab: 1, car: 1 },
    velocidad: 30,
    habilidades: [],
  },
  elfo: { nombre: "Elfo", bonos: { des: 2, intel: 1 }, velocidad: 30, habilidades: ["percepcion"] },
  enano: { nombre: "Enano", bonos: { con: 2, sab: 1 }, velocidad: 25, habilidades: [] },
  mediano: { nombre: "Mediano", bonos: { des: 2, car: 1 }, velocidad: 25, habilidades: [] },
  draconido: { nombre: "Dracónido", bonos: { fue: 2, car: 1 }, velocidad: 30, habilidades: [] },
  gnomo: { nombre: "Gnomo", bonos: { intel: 2, con: 1 }, velocidad: 25, habilidades: [] },
  semielfo: { nombre: "Semielfo", bonos: { car: 2, des: 1, con: 1 }, velocidad: 30, habilidades: [] },
  semiorco: { nombre: "Semiorco", bonos: { fue: 2, con: 1 }, velocidad: 30, habilidades: ["intimidacion"] },
  tiflin: { nombre: "Tiflin", bonos: { car: 2, intel: 1 }, velocidad: 30, habilidades: [] },
} as const satisfies Record<
  string,
  { nombre: string; bonos: Partial<Record<Atributo, number>>; velocidad: number; habilidades: Habilidad[] }
>;
export type Raza = keyof typeof RAZAS;

interface DatosClase {
  salvaciones: [Atributo, Atributo];
  /** De cuáles habilidades elige y cuántas. null: de cualquiera. */
  habilidades: Habilidad[] | null;
  cuantas: number;
  /** Equipo inicial del SRD (la opción con más CA). `sinArmadura`: Defensa sin armadura, suma ese atributo. */
  armadura: Armadura | null;
  escudo: boolean;
  sinArmadura?: Atributo;
}

const H = (...h: Habilidad[]) => h;

/** Lo que cada clase del SRD 5.1 da en el nivel 1 para armar la ficha. */
export const CLASES_INICIALES: Record<Clase, DatosClase> = {
  barbaro: {
    salvaciones: ["fue", "con"],
    habilidades: H(
      "trato_animales",
      "atletismo",
      "intimidacion",
      "naturaleza",
      "percepcion",
      "supervivencia",
    ),
    cuantas: 2,
    armadura: null,
    escudo: false,
    sinArmadura: "con",
  },
  bardo: { salvaciones: ["des", "car"], habilidades: null, cuantas: 3, armadura: "cuero", escudo: false },
  brujo: {
    salvaciones: ["sab", "car"],
    habilidades: H(
      "arcanos",
      "engano",
      "historia",
      "intimidacion",
      "investigacion",
      "naturaleza",
      "religion",
    ),
    cuantas: 2,
    armadura: "cuero",
    escudo: false,
  },
  clerigo: {
    salvaciones: ["sab", "car"],
    habilidades: H("historia", "perspicacia", "medicina", "persuasion", "religion"),
    cuantas: 2,
    armadura: "cota_de_escamas",
    escudo: true,
  },
  druida: {
    salvaciones: ["intel", "sab"],
    habilidades: H(
      "arcanos",
      "trato_animales",
      "perspicacia",
      "medicina",
      "naturaleza",
      "percepcion",
      "religion",
      "supervivencia",
    ),
    cuantas: 2,
    armadura: "cuero",
    escudo: true,
  },
  explorador: {
    salvaciones: ["fue", "des"],
    habilidades: H(
      "trato_animales",
      "atletismo",
      "perspicacia",
      "investigacion",
      "naturaleza",
      "percepcion",
      "sigilo",
      "supervivencia",
    ),
    cuantas: 3,
    armadura: "cota_de_escamas",
    escudo: false,
  },
  guerrero: {
    salvaciones: ["fue", "con"],
    habilidades: H(
      "acrobacias",
      "trato_animales",
      "atletismo",
      "historia",
      "perspicacia",
      "intimidacion",
      "percepcion",
      "supervivencia",
    ),
    cuantas: 2,
    armadura: "cota_de_malla",
    escudo: true,
  },
  hechicero: {
    salvaciones: ["con", "car"],
    habilidades: H("arcanos", "engano", "perspicacia", "intimidacion", "persuasion", "religion"),
    cuantas: 2,
    armadura: null,
    escudo: false,
  },
  mago: {
    salvaciones: ["intel", "sab"],
    habilidades: H("arcanos", "historia", "perspicacia", "investigacion", "medicina", "religion"),
    cuantas: 2,
    armadura: null,
    escudo: false,
  },
  monje: {
    salvaciones: ["fue", "des"],
    habilidades: H("acrobacias", "atletismo", "historia", "perspicacia", "religion", "sigilo"),
    cuantas: 2,
    armadura: null,
    escudo: false,
    sinArmadura: "sab",
  },
  paladin: {
    salvaciones: ["sab", "car"],
    habilidades: H("atletismo", "perspicacia", "intimidacion", "medicina", "persuasion", "religion"),
    cuantas: 2,
    armadura: "cota_de_malla",
    escudo: true,
  },
  picaro: {
    salvaciones: ["des", "intel"],
    habilidades: H(
      "acrobacias",
      "atletismo",
      "engano",
      "perspicacia",
      "intimidacion",
      "investigacion",
      "percepcion",
      "interpretacion",
      "persuasion",
      "juego_de_manos",
      "sigilo",
    ),
    // shortcut: sin las 2 pericias del pícaro (bono doble), cuando la creación las pregunte se suman como "pericia:".
    cuantas: 4,
    armadura: "cuero",
    escudo: false,
  },
};

export interface EleccionNivel1 {
  raza: Raza;
  clase: Clase;
  /** Qué número de la matriz estándar va a cada atributo, antes de los bonos raciales. */
  asignacion: Record<Atributo, number>;
  habilidadesClase: string[];
  /** El trasfondo da dos habilidades cualesquiera que no se repitan. */
  habilidadesTrasfondo: string[];
}

const nombres = (hs: readonly string[]) =>
  hs.map((h) => (esHabilidad(h) ? NOMBRE_HABILIDAD[h] : h)).join(", ");

/** Valida que la elección sea legal en el nivel 1 y calcula los números. Tira ErrorReglas explicando qué corregir. */
export function crearNivel1(e: EleccionNivel1) {
  const raza = RAZAS[e.raza];
  const clase = CLASES_INICIALES[e.clase];
  if (!raza)
    throw new ErrorReglas(`Raza desconocida: "${e.raza}". Opciones: ${Object.keys(RAZAS).join(", ")}.`);
  if (!clase) throw new ErrorReglas(`Clase desconocida: "${e.clase}".`);

  const usados = ATRIBUTOS.map((a) => e.asignacion[a]).sort((a, b) => b - a);
  if (usados.join() !== MATRIZ_ESTANDAR.join())
    throw new ErrorReglas(
      `Los atributos tienen que usar una vez cada número de la matriz estándar (${MATRIZ_ESTANDAR.join(", ")}); vinieron ${usados.join(", ")}.`,
    );

  const deClase = [...new Set(e.habilidadesClase)];
  const permitidas = clase.habilidades;
  if (
    deClase.length !== clase.cuantas ||
    deClase.some((h) => !esHabilidad(h) || (permitidas && !permitidas.includes(h)))
  )
    throw new ErrorReglas(
      `Un ${e.clase} elige ${clase.cuantas} habilidades distintas de: ${permitidas ? nombres(permitidas) : "cualquiera"}.`,
    );
  const yaTiene = new Set<string>([...deClase, ...raza.habilidades]);
  const deTrasfondo = [...new Set(e.habilidadesTrasfondo)];
  if (deTrasfondo.length !== 2 || deTrasfondo.some((h) => !esHabilidad(h) || yaTiene.has(h)))
    throw new ErrorReglas(
      `El trasfondo da 2 habilidades distintas que no tenga ya por clase o raza (ya tiene: ${nombres([...yaTiene])}).`,
    );

  const atributos = Object.fromEntries(
    ATRIBUTOS.map((a) => [a, e.asignacion[a] + ((raza.bonos as Partial<Record<Atributo, number>>)[a] ?? 0)]),
  ) as Record<Atributo, number>;
  const mod = (a: Atributo) => modificador(atributos[a]);
  const ca = clase.sinArmadura
    ? 10 + mod("des") + mod(clase.sinArmadura)
    : claseArmadura({ armadura: clase.armadura, modDes: mod("des"), escudo: clase.escudo });
  return {
    atributos,
    pvMax: pvMaximos(e.clase, 1, mod("con")),
    ca,
    velocidad: raza.velocidad,
    competencias: [
      ...clase.salvaciones.map((a) => `salvacion:${a}`),
      ...[...yaTiene, ...deTrasfondo].map((h) => `habilidad:${h}`),
    ],
  };
}
