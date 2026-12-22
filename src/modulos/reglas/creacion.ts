import { armaduraEn, esEscudo } from "./armaduras";
import { reconocerArma } from "./armas";
import { ErrorReglas } from "./azar";
import { pvMaximos, type Clase } from "./clases";
import { caDe, puestoAjeno, sabeUsarArma, type Puesto } from "./competencias";
import { equipoInicial, type EleccionEquipo, type Trasfondo } from "./equipo-inicial";
import { ATRIBUTOS, esHabilidad, modificador, type Atributo, type Habilidad } from "./ficha";
import { esEnanoDeLasColinas } from "./razas";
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
  },
  bardo: { salvaciones: ["des", "car"], habilidades: null, cuantas: 3 },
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
  },
  clerigo: {
    salvaciones: ["sab", "car"],
    habilidades: H("historia", "perspicacia", "medicina", "persuasion", "religion"),
    cuantas: 2,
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
  },
  hechicero: {
    salvaciones: ["con", "car"],
    habilidades: H("arcanos", "engano", "perspicacia", "intimidacion", "persuasion", "religion"),
    cuantas: 2,
  },
  mago: {
    salvaciones: ["intel", "sab"],
    habilidades: H("arcanos", "historia", "perspicacia", "investigacion", "medicina", "religion"),
    cuantas: 2,
  },
  monje: {
    salvaciones: ["fue", "des"],
    habilidades: H("acrobacias", "atletismo", "historia", "perspicacia", "religion", "sigilo"),
    cuantas: 2,
  },
  paladin: {
    salvaciones: ["sab", "car"],
    habilidades: H("atletismo", "perspicacia", "intimidacion", "medicina", "persuasion", "religion"),
    cuantas: 2,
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
    cuantas: 4,
  },
};

/**
 * Conjuros que elige cada clase lanzadora en el nivel 1 (SRD 5.1): trucos y conjuros de nivel 1.
 * Clérigo y druida preparan su modificador de Sabiduría + 1 (mínimo 1); el mago anota 6 en su libro.
 * Que cada nombre sea de la lista de su clase lo valida guiada.ts contra el catálogo.
 */
export const CONJUROS_INICIALES: Partial<Record<Clase, { trucos: number; conjuros: number | "sab" }>> = {
  bardo: { trucos: 2, conjuros: 4 },
  brujo: { trucos: 2, conjuros: 2 },
  clerigo: { trucos: 3, conjuros: "sab" },
  druida: { trucos: 2, conjuros: "sab" },
  hechicero: { trucos: 4, conjuros: 2 },
  mago: { trucos: 3, conjuros: 6 },
};

export interface EleccionNivel1 {
  raza: Raza;
  clase: Clase;
  /** Qué número de la matriz estándar va a cada atributo, antes de los bonos raciales. */
  asignacion: Record<Atributo, number>;
  habilidadesClase: string[];
  /** El trasfondo da dos habilidades cualesquiera que no se repitan. */
  habilidadesTrasfondo: string[];
  trucos?: string[];
  conjuros?: string[];
  /** El trasfondo del manual del que salen su equipo y su oro, y lo que elige si deja elegir. */
  trasfondo: Trasfondo;
  eligeTrasfondo: string | null;
  equipoClase: readonly EleccionEquipo[];
  /** Pericia del pícaro: dos de sus habilidades, o una y las herramientas de ladrón. Vacío en las demás. */
  pericias: readonly string[];
}

export const HERRAMIENTAS_DE_LADRON = "herramientas_ladron";
/** Cómo queda anotada en los rasgos la pericia con las herramientas de ladrón (no es una habilidad). */
export const PERICIA_LADRON = "Pericia con herramientas de ladrón";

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
  const suyas = [...yaTiene, ...deTrasfondo];
  const pericias = [...new Set(e.pericias)];
  if (
    pericias.length !== (e.clase === "picaro" ? 2 : 0) ||
    pericias.some((h) => h !== HERRAMIENTAS_DE_LADRON && !suyas.includes(h))
  )
    throw new ErrorReglas(
      e.clase === "picaro"
        ? `Un picaro elige 2 pericias distintas entre sus habilidades (${suyas.join(", ")}) y ${HERRAMIENTAS_DE_LADRON}.`
        : `Un ${e.clase} no tiene pericias en el nivel 1: van vacías.`,
    );
  const quien = { clase: e.clase, subclase: null, nivel: 1, otras_clases: [], raza: raza.nombre, atributos };
  const { equipo, oro } = equipoInicial({
    ...e,
    sabe: (cosa) => {
      const arma = reconocerArma(cosa);
      return arma ? sabeUsarArma(quien, arma) : !puestoAjeno(quien, { armadura: cosa, escudo: null });
    },
  });
  // Se pone la armadura y el escudo que le tocaron.
  const puesto: Puesto = {
    armadura: equipo.find((x) => armaduraEn(x)) ?? null,
    escudo: equipo.find(esEscudo) ?? null,
  };
  const magia = CONJUROS_INICIALES[e.clase];
  const trucos = [...new Set(e.trucos ?? [])];
  const conjuros = [...new Set(e.conjuros ?? [])];
  const cuantos = magia && (magia.conjuros === "sab" ? Math.max(1, mod("sab") + 1) : magia.conjuros);
  if (trucos.length !== (magia?.trucos ?? 0) || conjuros.length !== (cuantos ?? 0))
    throw new ErrorReglas(
      magia
        ? `Un ${e.clase} empieza con ${magia.trucos} trucos y ${cuantos} conjuros de nivel 1 distintos, de su lista.`
        : `Un ${e.clase} no lanza conjuros en el nivel 1: trucos y conjuros van vacíos.`,
    );

  return {
    atributos,
    equipo,
    oro,
    puesto,
    conjuros: [...trucos.map((t) => `${t} (truco)`), ...conjuros],
    pvMax: pvMaximos(e.clase, 1, mod("con")) + (esEnanoDeLasColinas(raza.nombre) ? 1 : 0),
    ca: caDe(quien, puesto),
    velocidad: raza.velocidad,
    competencias: [
      ...clase.salvaciones.map((a) => `salvacion:${a}`),
      ...suyas.map((h) => `habilidad:${h}`),
      ...pericias.filter(esHabilidad).map((h) => `pericia:${h}`),
    ],
    rasgos: pericias.includes(HERRAMIENTAS_DE_LADRON) ? [PERICIA_LADRON] : [],
  };
}
