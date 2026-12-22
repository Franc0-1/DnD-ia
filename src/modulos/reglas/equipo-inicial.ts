import { ARMAS, reconocerArma } from "./armas";
import { ErrorReglas } from "./azar";
import type { Clase } from "./clases";
import { SIMPLES } from "./competencias";
import type { Habilidad } from "./ficha";

// Con qué empieza cada clase y cada trasfondo (Manual del Jugador, caps. 3 y 4): lo que elige el jugador y lo fijo.

const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const nombresDe = (simple: boolean, cuerpoACuerpo: boolean) =>
  ARMAS.filter((a) => SIMPLES.includes(a.nombre) === simple && (!cuerpoACuerpo || !a.largo)).map(
    (a) => a.nombre,
  );

export const INSTRUMENTOS = [
  ...[
    "Chirimía",
    "Cuerno",
    "Dulcémele",
    "Flauta",
    "Flauta de pan",
    "Gaita",
    "Laúd",
    "Lira",
    "Tambor",
    "Viola",
  ],
];
export const DE_ARTESANO = [
  ...["albañil", "alfarero", "alquimista", "calígrafo", "carpintero", "cartógrafo", "cervecero", "cocinero"],
  ...["herrero", "hojalatero", "joyero", "peletero", "pintor", "soplador de vidrio", "tallista", "tejedor"],
  ...["zapatero"],
].map((x) => `Herramientas de ${x}`);

/** De qué se elige cuando la opción no nombra una cosa. */
export const LISTAS = {
  simple: { nombre: "arma simple", de: nombresDe(true, false) },
  simple_cc: { nombre: "arma simple cuerpo a cuerpo", de: nombresDe(true, true) },
  marcial: { nombre: "arma marcial", de: nombresDe(false, false) },
  marcial_cc: { nombre: "arma marcial cuerpo a cuerpo", de: nombresDe(false, true) },
  instrumento: { nombre: "instrumento musical", de: INSTRUMENTOS },
  artesano: { nombre: "herramientas de artesano", de: DE_ARTESANO },
  juego: { nombre: "juego", de: ["Dados de hueso", "Baraja de cartas"] },
  estafa: {
    nombre: "herramienta de estafa",
    de: [
      "Diez botellas con líquido de color",
      "Dados cargados",
      "Baraja marcada",
      "Anillo de sello de un duque imaginario",
    ],
  },
};
type Lista = keyof typeof LISTAS;

interface Opcion {
  da: string[];
  /** Además elige de esa lista, esa cantidad. */
  elige?: Lista;
  cuantos?: number;
  /** Solo si sabe usarlo (el martillo de guerra y la cota de malla del clérigo). */
  siSabe?: boolean;
}
const da = (...cosas: string[]): Opcion => ({ da: cosas });
const elige = (lista: Lista, cuantos = 1, ...ademas: string[]): Opcion => ({
  da: ademas,
  elige: lista,
  cuantos,
});
const siSabe = (cosa: string): Opcion => ({ da: [cosa], siSabe: true });

const VIROTES = da("Ballesta ligera (20 virotes)");
const EXPLORADOR = da("Paquete de explorador");
const MAZMORRA = da("Paquete de mazmorra");
const ERUDITO = da("Paquete de erudito");
const SACERDOTE = da("Paquete de sacerdote");
const FOCO = [da("Bolsa de componentes"), da("Canalizador arcano")];

/** `opciones`: una elección por fila, entre a, b y c. `fijo`: lo que recibe siempre. */
export const EQUIPO_DE_CLASE: Record<Clase, { opciones: Opcion[][]; fijo: string[] }> = {
  barbaro: {
    opciones: [
      [da("Gran hacha"), elige("marcial_cc")],
      [da("Hacha de mano (2)"), elige("simple")],
    ],
    fijo: ["Jabalina (4)", "Paquete de explorador"],
  },
  bardo: {
    opciones: [
      [da("Estoque"), da("Espada larga"), elige("simple")],
      [da("Paquete de diplomático"), da("Paquete de artista")],
      [da("Lira"), elige("instrumento")],
    ],
    fijo: ["Armadura de cuero", "Daga"],
  },
  brujo: {
    opciones: [[VIROTES, elige("simple")], FOCO, [ERUDITO, MAZMORRA], [elige("simple")]],
    fijo: ["Armadura de cuero", "Daga (2)"],
  },
  clerigo: {
    opciones: [
      [da("Maza"), siSabe("Martillo de guerra")],
      [da("Cota de escamas"), da("Armadura de cuero"), siSabe("Cota de malla")],
      [VIROTES, elige("simple")],
      [SACERDOTE, EXPLORADOR],
    ],
    fijo: ["Escudo", "Símbolo sagrado"],
  },
  druida: {
    opciones: [
      [da("Escudo de madera"), elige("simple")],
      [da("Cimitarra"), elige("simple_cc")],
    ],
    fijo: ["Armadura de cuero", "Paquete de explorador", "Foco druídico"],
  },
  explorador: {
    opciones: [
      [da("Cota de escamas"), da("Armadura de cuero")],
      [da("Espada corta (2)"), elige("simple_cc", 2)],
      [MAZMORRA, EXPLORADOR],
    ],
    fijo: ["Arco largo (20 flechas)"],
  },
  guerrero: {
    opciones: [
      [da("Cota de malla"), da("Armadura de cuero", "Arco largo (20 flechas)")],
      [elige("marcial", 1, "Escudo"), elige("marcial", 2)],
      [VIROTES, da("Hacha de mano (2)")],
      [MAZMORRA, EXPLORADOR],
    ],
    fijo: [],
  },
  hechicero: {
    opciones: [[VIROTES, elige("simple")], FOCO, [MAZMORRA, EXPLORADOR]],
    fijo: ["Daga (2)"],
  },
  mago: {
    opciones: [[da("Bastón"), da("Daga")], FOCO, [ERUDITO, EXPLORADOR]],
    fijo: ["Libro de conjuros"],
  },
  monje: {
    opciones: [
      [da("Espada corta"), elige("simple")],
      [MAZMORRA, EXPLORADOR],
    ],
    fijo: ["Dardos (10)"],
  },
  paladin: {
    opciones: [
      [elige("marcial", 1, "Escudo"), elige("marcial", 2)],
      [da("Jabalina (5)"), elige("simple_cc")],
      [SACERDOTE, EXPLORADOR],
    ],
    fijo: ["Cota de malla", "Símbolo sagrado"],
  },
  picaro: {
    opciones: [
      [da("Estoque"), da("Espada corta")],
      [da("Arco corto (20 flechas)"), da("Espada corta")],
      [da("Paquete de ladrón"), MAZMORRA, EXPLORADOR],
    ],
    fijo: ["Armadura de cuero", "Daga (2)", "Herramientas de ladrón"],
  },
};

interface DatosTrasfondo {
  nombre: string;
  /** Las que da el manual (si ya tiene una por la clase o la raza, elige otra). */
  habilidades: [Habilidad, Habilidad];
  equipo: string[];
  elige?: Lista;
  oro: number;
}
export const TRASFONDOS = {
  acolito: {
    nombre: "Acólito",
    habilidades: ["perspicacia", "religion"],
    equipo: ["Símbolo sagrado", "Libro de oraciones", "Barritas de incienso (5)", "Vestiduras", "Ropa común"],
    oro: 15,
  },
  artesano: {
    nombre: "Artesano gremial",
    habilidades: ["perspicacia", "persuasion"],
    equipo: ["Carta de presentación del gremio", "Ropa de viaje"],
    elige: "artesano",
    oro: 15,
  },
  artista: {
    nombre: "Artista",
    habilidades: ["acrobacias", "interpretacion"],
    equipo: ["Recuerdo de un admirador", "Disfraz"],
    elige: "instrumento",
    oro: 15,
  },
  charlatan: {
    nombre: "Charlatán",
    habilidades: ["engano", "juego_de_manos"],
    equipo: ["Ropa fina", "Kit de disfraz"],
    elige: "estafa",
    oro: 15,
  },
  criminal: {
    nombre: "Criminal",
    habilidades: ["engano", "sigilo"],
    equipo: ["Palanca", "Ropa común oscura con capucha"],
    oro: 15,
  },
  ermitanio: {
    nombre: "Ermitaño",
    habilidades: ["medicina", "religion"],
    equipo: ["Pergamino con tus notas", "Manta de invierno", "Ropa común", "Kit de herboristería"],
    oro: 5,
  },
  forastero: {
    nombre: "Forastero",
    habilidades: ["atletismo", "supervivencia"],
    equipo: ["Bastón", "Trampa de caza", "Trofeo de un animal", "Ropa de viaje"],
    oro: 10,
  },
  heroe_del_pueblo: {
    nombre: "Héroe del pueblo",
    habilidades: ["trato_animales", "supervivencia"],
    equipo: ["Pala", "Olla de hierro", "Ropa común"],
    elige: "artesano",
    oro: 10,
  },
  huerfano: {
    nombre: "Huérfano",
    habilidades: ["juego_de_manos", "sigilo"],
    equipo: [
      "Cuchillo pequeño",
      "Mapa de tu ciudad",
      "Ratón mascota",
      "Recuerdo de tus padres",
      "Ropa común",
    ],
    oro: 10,
  },
  marinero: {
    nombre: "Marinero",
    habilidades: ["atletismo", "percepcion"],
    equipo: ["Garrote", "Cuerda de seda (50 pies)", "Amuleto de la suerte", "Ropa común"],
    oro: 10,
  },
  noble: {
    nombre: "Noble",
    habilidades: ["historia", "persuasion"],
    equipo: ["Ropa fina", "Anillo de sello", "Pergamino con tu genealogía"],
    oro: 25,
  },
  sabio: {
    nombre: "Sabio",
    habilidades: ["arcanos", "historia"],
    equipo: ["Tintero", "Pluma", "Cuchillo pequeño", "Carta de un colega muerto", "Ropa común"],
    oro: 10,
  },
  soldado: {
    nombre: "Soldado",
    habilidades: ["atletismo", "intimidacion"],
    equipo: ["Insignia de tu rango", "Trofeo de un enemigo", "Ropa común"],
    elige: "juego",
    oro: 10,
  },
} as const satisfies Record<string, DatosTrasfondo>;
export type Trasfondo = keyof typeof TRASFONDOS;

/** Una elección del equipo de clase: qué opción y, si deja elegir, qué. */
export interface EleccionEquipo {
  opcion: "a" | "b" | "c";
  elegido: string[];
}

const textoOpcion = (o: Opcion) =>
  [
    ...(o.elige ? [`${o.cuantos} ${LISTAS[o.elige].nombre} a elección`] : []),
    ...o.da,
    ...(o.siSabe ? ["(solo si sabe usarlo)"] : []),
  ].join(" + ");
const LETRAS = ["a", "b", "c"] as const;
/** Las elecciones de esa clase en palabras: "1) a: Gran hacha; b: 1 arma marcial cuerpo a cuerpo a elección. 2) …" */
export const textoOpciones = (clase: Clase) =>
  EQUIPO_DE_CLASE[clase].opciones
    .map((fila, i) => `${i + 1}) ${fila.map((o, j) => `${LETRAS[j]}: ${textoOpcion(o)}`).join("; ")}`)
    .join(". ");
/** Lo que hay en cada lista, para que la IA elija con esos nombres. */
export const textoListas = () =>
  (["simple", "marcial", "instrumento", "artesano", "juego", "estafa"] as const)
    .map((l) => `${LISTAS[l].nombre}: ${LISTAS[l].de.join(", ")}`)
    .join(". ");

/** Pasa lo elegido a los nombres de la lista; ErrorReglas con las opciones si alguno no está o falta. */
function deLaLista(lista: Lista, cuantos: number, elegidos: string[], para: string): string[] {
  const { nombre, de } = LISTAS[lista];
  const bien = elegidos.flatMap((x) => {
    const n = de.find((k) => plano(k) === plano(x)) ?? de.find((k) => k === reconocerArma(x)?.nombre);
    return n ? [n] : [];
  });
  if (bien.length < cuantos)
    throw new ErrorReglas(`${para}: falta elegir ${cuantos} ${nombre}. Opciones: ${de.join(", ")}.`);
  return bien.slice(0, cuantos);
}

/** Dos líneas de lo mismo en una: "Daga" y "Daga (2)" son "Daga (3)". */
function juntar(cosas: string[]): string[] {
  const cuantas = new Map<string, number>();
  for (const cosa of cosas) {
    const [, nombre, n] = /^(.*?)(?: \((\d+)\))?$/.exec(cosa)!;
    cuantas.set(nombre!, (cuantas.get(nombre!) ?? 0) + Number(n ?? 1));
  }
  return [...cuantas].map(([nombre, n]) => (n > 1 ? `${nombre} (${n})` : nombre));
}

/** Con las dos manos: no se usan con escudo. */
const DOS_MANOS = [
  ...["Gran hacha", "Espadón", "Mazo", "Alabarda", "Guja", "Pica", "Arco largo", "Ballesta pesada"],
];

/** Todo lo que lleva al empezar. `sabe`: si su clase y su raza saben usar esa arma o armadura. */
export function equipoInicial(e: {
  clase: Clase;
  trasfondo: Trasfondo;
  equipoClase: readonly EleccionEquipo[];
  eligeTrasfondo: string | null;
  sabe: (cosa: string) => boolean;
}): { equipo: string[]; oro: number } {
  const { opciones, fijo } = EQUIPO_DE_CLASE[e.clase];
  if (e.equipoClase.length !== opciones.length)
    throw new ErrorReglas(
      `Un ${e.clase} hace ${opciones.length} elecciones de equipo, en este orden: ${textoOpciones(e.clase)}.`,
    );
  const deClase = opciones.flatMap((fila, i) => {
    const { opcion, elegido } = e.equipoClase[i]!;
    const o = fila[LETRAS.indexOf(opcion)];
    const cual = `En la elección ${i + 1} del equipo de ${e.clase}`;
    if (!o) throw new ErrorReglas(`${cual} no hay opción ${opcion}. Son: ${textoOpciones(e.clase)}.`);
    if (o.siSabe && !e.sabe(o.da[0]!))
      throw new ErrorReglas(`${cual}, ${o.da[0]} es solo para quien sabe usarlo: elegí otra opción.`);
    const suyo = o.elige ? deLaLista(o.elige, o.cuantos!, elegido, cual) : [];
    if (o.da.includes("Escudo") && suyo.some((x) => DOS_MANOS.includes(x)))
      throw new ErrorReglas(
        `${cual}, ${suyo[0]} usa las dos manos y no deja llevar escudo: otra arma o la opción b.`,
      );
    return [...suyo, ...o.da];
  });
  const t: DatosTrasfondo = TRASFONDOS[e.trasfondo];
  const deTrasfondo = t.elige
    ? deLaLista(t.elige, 1, e.eligeTrasfondo ? [e.eligeTrasfondo] : [], `En el trasfondo ${t.nombre}`)
    : [];
  // Las armas primero, como en la hoja.
  const todo = juntar([...deClase, ...fijo, ...t.equipo, ...deTrasfondo]);
  return {
    equipo: [...todo.filter((x) => reconocerArma(x)), ...todo.filter((x) => !reconocerArma(x))],
    oro: t.oro,
  };
}
