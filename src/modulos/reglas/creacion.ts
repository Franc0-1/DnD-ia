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

/** Arma inicial: nombre, dado, tipo de daño y con qué atributo pega ("fino": el mejor entre Fuerza y Destreza). */
type Arma = [string, string, string, "fue" | "des" | "fino"];
/**
 * Equipo inicial del SRD 5.1 de cada clase (la opción que coincide con la armadura de CLASES_INICIALES).
 * shortcut: sin el equipo del trasfondo ni las opciones de la clase; el jugador las cambia charlando con el DM.
 */
const EQUIPO_INICIAL: Record<Clase, { armas: Arma[]; resto: string[] }> = {
  barbaro: {
    armas: [
      ["Gran hacha", "1d12", "cortante", "fue"],
      ["Hacha de mano (2, arrojadizas)", "1d6", "cortante", "fue"],
    ],
    resto: ["4 jabalinas", "Paquete de explorador"],
  },
  bardo: {
    armas: [
      ["Estoque", "1d8", "perforante", "fino"],
      ["Daga", "1d4", "perforante", "fino"],
    ],
    resto: ["Armadura de cuero", "Laúd", "Paquete de diplomático"],
  },
  brujo: {
    armas: [
      ["Ballesta ligera (20 virotes)", "1d8", "perforante", "des"],
      ["Daga (2)", "1d4", "perforante", "fino"],
    ],
    resto: ["Armadura de cuero", "Canalizador arcano", "Paquete de erudito"],
  },
  clerigo: {
    armas: [
      ["Maza", "1d6", "contundente", "fue"],
      ["Ballesta ligera (20 virotes)", "1d8", "perforante", "des"],
    ],
    resto: ["Cota de escamas", "Escudo", "Símbolo sagrado", "Paquete de sacerdote"],
  },
  druida: {
    armas: [["Cimitarra", "1d6", "cortante", "fino"]],
    resto: ["Escudo de madera", "Armadura de cuero", "Foco druídico", "Paquete de explorador"],
  },
  explorador: {
    armas: [
      ["Espada corta (2)", "1d6", "perforante", "fino"],
      ["Arco largo (20 flechas)", "1d8", "perforante", "des"],
    ],
    resto: ["Cota de escamas", "Paquete de explorador"],
  },
  guerrero: {
    armas: [
      ["Espada larga", "1d8", "cortante", "fue"],
      ["Ballesta ligera (20 virotes)", "1d8", "perforante", "des"],
    ],
    resto: ["Cota de malla", "Escudo", "Paquete de explorador"],
  },
  hechicero: {
    armas: [
      ["Ballesta ligera (20 virotes)", "1d8", "perforante", "des"],
      ["Daga (2)", "1d4", "perforante", "fino"],
    ],
    resto: ["Bolsa de componentes", "Paquete de explorador"],
  },
  mago: {
    armas: [
      ["Bastón", "1d6", "contundente", "fue"],
      ["Daga", "1d4", "perforante", "fino"],
    ],
    resto: ["Libro de conjuros", "Bolsa de componentes", "Paquete de erudito"],
  },
  monje: {
    armas: [
      ["Espada corta", "1d6", "perforante", "fino"],
      ["Dardos (10)", "1d4", "perforante", "fino"],
    ],
    resto: ["Paquete de explorador"],
  },
  paladin: {
    armas: [
      ["Espada larga", "1d8", "cortante", "fue"],
      ["Jabalina (5)", "1d6", "perforante", "fue"],
    ],
    resto: ["Cota de malla", "Escudo", "Símbolo sagrado", "Paquete de sacerdote"],
  },
  picaro: {
    armas: [
      ["Estoque", "1d8", "perforante", "fino"],
      ["Arco corto (20 flechas)", "1d6", "perforante", "des"],
    ],
    resto: ["Armadura de cuero", "Herramientas de ladrón", "Paquete de ladrón"],
  },
};

/**
 * Conjuros que elige cada clase lanzadora en el nivel 1 (SRD 5.1): trucos y conjuros de nivel 1.
 * Clérigo y druida preparan su modificador de Sabiduría + 1 (mínimo 1); el mago anota 6 en su libro.
 * shortcut: no se valida que cada nombre sea un conjuro de la lista de su clase; cuando se cargue el catálogo, validarlo.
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

  const { armas, resto } = EQUIPO_INICIAL[e.clase];
  // Todas las clases son competentes con sus armas iniciales: bono = atributo + 2 en nivel 1.
  const ataques = armas.map(([nombre, dado, tipo, atributo]) => {
    const m = atributo === "fino" ? Math.max(mod("fue"), mod("des")) : mod(atributo);
    const s = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
    return `${nombre}: ${s(m + 2)}, ${dado}${m === 0 ? "" : s(m)} ${tipo}`;
  });
  return {
    atributos,
    equipo: [...armas.map(([nombre]) => nombre), ...resto],
    ataques,
    conjuros: [...trucos.map((t) => `${t} (truco)`), ...conjuros],
    pvMax: pvMaximos(e.clase, 1, mod("con")),
    ca,
    velocidad: raza.velocidad,
    competencias: [
      ...clase.salvaciones.map((a) => `salvacion:${a}`),
      ...[...yaTiene, ...deTrasfondo].map((h) => `habilidad:${h}`),
    ],
  };
}
