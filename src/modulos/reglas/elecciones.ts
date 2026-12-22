import { ErrorReglas } from "./azar";
import type { Clase } from "./clases";
import { CLASES_INICIALES } from "./creacion";
import { HABILIDADES, type Habilidad } from "./ficha";
import { NOMBRE_HABILIDAD } from "./textos";

/**
 * Las elecciones que traen algunos rasgos al subir de nivel (SRD 5.1, con resúmenes propios): estilos de combate,
 * invocaciones, metamagia, pericias y demás. Las de tipo "rasgo" se anotan en los rasgos como "Prefijo: Nombre";
 * las de habilidades se suman a las competencias.
 */
interface Opcion {
  nombre: string;
  texto: string;
  /** Requisitos: nivel mínimo, un don del pacto o un truco que tiene que saber. */
  nivel?: number;
  pacto?: string;
  truco?: string;
  /** Competencias que suma (como en la columna competencias). */
  da?: string[];
}

type Tipo =
  | { tipo: "rasgo"; prefijo: string; opciones: Opcion[] }
  /** Pericia: entre las habilidades en las que ya es competente. */
  | { tipo: "pericia" }
  /** Competencia nueva: entre las que todavía no tiene (`de`: de esa lista; si no, de cualquiera). */
  | { tipo: "habilidad"; de?: Habilidad[] | null };

const ESTILOS: Record<string, Opcion> = {
  arqueria: { nombre: "Arquería", texto: "+2 a los ataques a distancia" },
  defensa: { nombre: "Defensa", texto: "+1 a la CA si llevás armadura" },
  duelo: { nombre: "Duelo", texto: "+2 al daño con un arma en una mano y nada en la otra" },
  grande: { nombre: "Combate con armas grandes", texto: "repetís los 1 y 2 en el daño de armas a dos manos" },
  proteccion: {
    nombre: "Protección",
    texto: "con escudo, el que ataca a un aliado cercano tiene desventaja",
  },
  dos: { nombre: "Combate con dos armas", texto: "sumás tu modificador al daño del segundo ataque" },
};
const estilos = (...claves: (keyof typeof ESTILOS)[]): Tipo => ({
  tipo: "rasgo",
  prefijo: "Estilo de combate",
  opciones: claves.map((k) => ESTILOS[k]!),
});

const habilidadAlSumar = (clase: Clase) => ({
  titulo: "Habilidad nueva",
  ayuda: "Al sumar esta clase aprendés una habilidad de su lista.",
  tipo: "habilidad" as const,
  de: CLASES_INICIALES[clase].habilidades,
});

const TERRENOS = ["Ártico", "Costa", "Desierto", "Bosque", "Pradera", "Montaña", "Pantano", "Infraoscuridad"];
const PACTO = "Don del pacto";

export const CATALOGO_ELECCIONES: Record<string, { titulo: string; ayuda: string } & Tipo> = {
  estilo_guerrero: {
    titulo: "Estilo de combate",
    ayuda: "Tu forma de pelear: te da una ventaja chica pero constante.",
    ...estilos("arqueria", "defensa", "duelo", "grande", "proteccion", "dos"),
  },
  estilo_paladin: {
    titulo: "Estilo de combate",
    ayuda: "Tu forma de pelear: te da una ventaja chica pero constante.",
    ...estilos("defensa", "duelo", "grande", "proteccion"),
  },
  estilo_explorador: {
    titulo: "Estilo de combate",
    ayuda: "Tu forma de pelear: te da una ventaja chica pero constante.",
    ...estilos("arqueria", "defensa", "duelo", "dos"),
  },
  pericia: {
    titulo: "Pericia",
    ayuda: "En estas habilidades (de las que ya sabés) tu bono de competencia cuenta doble.",
    tipo: "pericia",
  },
  competencias_saber: {
    titulo: "Competencias adicionales",
    ayuda: "Habilidades nuevas en las que pasás a ser competente.",
    tipo: "habilidad",
  },
  habilidad_bardo: habilidadAlSumar("bardo"),
  habilidad_explorador: habilidadAlSumar("explorador"),
  habilidad_picaro: habilidadAlSumar("picaro"),
  invocacion: {
    titulo: "Invocaciones sobrenaturales",
    ayuda: "Poderes que te dio tu patrón. Algunos piden un nivel, un don del pacto o saber Estallido arcano.",
    tipo: "rasgo",
    prefijo: "Invocación",
    opciones: [
      { nombre: "Armadura de sombras", texto: "te lanzás armadura de mago cuando quieras" },
      {
        nombre: "Estallido agonizante",
        texto: "sumás tu Carisma al daño de Estallido arcano",
        truco: "Estallido arcano",
      },
      { nombre: "Estallido repulsor", texto: "Estallido arcano empuja 10 pies", truco: "Estallido arcano" },
      { nombre: "Lanza arcana", texto: "Estallido arcano llega a 300 pies", truco: "Estallido arcano" },
      { nombre: "Habla de bestias", texto: "hablás con animales cuando quieras" },
      {
        nombre: "Influencia seductora",
        texto: "competencia en Engaño y Persuasión",
        da: ["habilidad:engano", "habilidad:persuasion"],
      },
      { nombre: "Vista del diablo", texto: "ves en la oscuridad, incluso mágica, a 120 pies" },
      { nombre: "Vista sobrenatural", texto: "detectás magia cuando quieras" },
      { nombre: "Ojos del guardián de runas", texto: "leés cualquier escritura" },
      { nombre: "Vigor infernal", texto: "te lanzás falsa vida cuando quieras" },
      { nombre: "Mirada de dos mentes", texto: "ves y oís por los sentidos de alguien que tocás" },
      { nombre: "Máscara de muchos rostros", texto: "te disfrazás cuando quieras" },
      { nombre: "Visiones brumosas", texto: "creás una imagen silenciosa cuando quieras" },
      { nombre: "Ladrón de cinco destinos", texto: "perdición una vez por descanso largo" },
      {
        nombre: "Libro de secretos antiguos",
        texto: "anotás y lanzás rituales en tu libro",
        pacto: "Pacto del tomo",
      },
      {
        nombre: "Voz del amo de la cadena",
        texto: "hablás y ves a través de tu familiar a cualquier distancia",
        pacto: "Pacto de la cadena",
      },
      { nombre: "Lodazal mental", texto: "ralentizar una vez por descanso largo", nivel: 5 },
      { nombre: "Uno con las sombras", texto: "en la penumbra, quieto, te volvés invisible", nivel: 5 },
      { nombre: "Signo de mal agüero", texto: "imprecación una vez por descanso largo", nivel: 5 },
      {
        nombre: "Filo sediento",
        texto: "atacás dos veces con tu arma de pacto",
        nivel: 5,
        pacto: "Pacto del filo",
      },
      { nombre: "Susurros hechiceros", texto: "compulsión una vez por descanso largo", nivel: 7 },
      { nombre: "Palabra temible", texto: "confusión una vez por descanso largo", nivel: 7 },
      { nombre: "Escultor de carne", texto: "polimorfar una vez por descanso largo", nivel: 7 },
      { nombre: "Paso ascendente", texto: "levitás cuando quieras", nivel: 9 },
      { nombre: "Siervos del caos", texto: "conjurás un elemental una vez por descanso largo", nivel: 9 },
      { nombre: "Salto sobrenatural", texto: "saltás lejos cuando quieras", nivel: 9 },
      { nombre: "Susurros de la tumba", texto: "hablás con los muertos cuando quieras", nivel: 9 },
      {
        nombre: "Bebevidas",
        texto: "tu arma de pacto suma tu Carisma en daño necrótico",
        nivel: 12,
        pacto: "Pacto del filo",
      },
      {
        nombre: "Cadenas de Carceri",
        texto: "inmovilizás celestiales, infernales o elementales",
        nivel: 15,
        pacto: "Pacto de la cadena",
      },
      { nombre: "Maestro de las mil formas", texto: "cambiás tu aspecto cuando quieras", nivel: 15 },
      { nombre: "Visiones de reinos lejanos", texto: "un ojo arcano cuando quieras", nivel: 15 },
      { nombre: "Vista de bruja", texto: "ves la forma verdadera de cambiaformas e ilusiones", nivel: 15 },
    ],
  },
  pacto: {
    titulo: PACTO,
    ayuda: "El regalo de tu patrón. Algunas invocaciones lo piden.",
    tipo: "rasgo",
    prefijo: PACTO,
    opciones: [
      {
        nombre: "Pacto de la cadena",
        texto: "un familiar especial (diablillo, cuasit, pseudodragón o duendecillo)",
      },
      { nombre: "Pacto del filo", texto: "creás un arma de pacto de la nada, y sabés usarla" },
      { nombre: "Pacto del tomo", texto: "un libro con tres trucos de cualquier clase" },
    ],
  },
  metamagia: {
    titulo: "Metamagia",
    ayuda: "Formas de cambiar tus conjuros gastando puntos de hechicería.",
    tipo: "rasgo",
    prefijo: "Metamagia",
    opciones: [
      { nombre: "Conjuro cuidadoso", texto: "1 punto: tus aliados pasan la salvación" },
      { nombre: "Conjuro distante", texto: "1 punto: el doble de alcance" },
      { nombre: "Conjuro potenciado", texto: "1 punto: repetís algunos dados de daño" },
      { nombre: "Conjuro extendido", texto: "1 punto: dura el doble" },
      { nombre: "Conjuro elevado", texto: "3 puntos: el objetivo tiene desventaja en la salvación" },
      { nombre: "Conjuro acelerado", texto: "2 puntos: lo lanzás como acción adicional" },
      { nombre: "Conjuro sutil", texto: "1 punto: sin palabras ni gestos" },
      { nombre: "Conjuro duplicado", texto: "puntos según el nivel: alcanza a un segundo objetivo" },
    ],
  },
  enemigo: {
    titulo: "Enemigo predilecto",
    ayuda: "Criaturas que estudiaste: tenés ventaja para rastrearlas y recordar lo que sabés de ellas.",
    tipo: "rasgo",
    prefijo: "Enemigo predilecto",
    opciones: [
      "Aberraciones",
      "Bestias",
      "Celestiales",
      "Constructos",
      "Dragones",
      "Elementales",
      "Feéricos",
      "Infernales",
      "Gigantes",
      "Monstruosidades",
      "Cienos",
      "Plantas",
      "Muertos vivientes",
      "Dos razas humanoides (con el DM)",
    ].map((nombre) => ({ nombre, texto: "" })),
  },
  terreno: {
    titulo: "Explorador nato",
    ayuda: "Un terreno que conocés: el grupo no se pierde ahí y viaja mejor.",
    tipo: "rasgo",
    prefijo: "Explorador nato",
    opciones: TERRENOS.map((nombre) => ({ nombre, texto: "" })),
  },
  tierra: {
    titulo: "Tierra de tu círculo",
    ayuda: "La tierra donde te iniciaste: define tus conjuros de círculo.",
    tipo: "rasgo",
    prefijo: "Tierra del círculo",
    opciones: TERRENOS.map((nombre) => ({ nombre, texto: "" })),
  },
  ancestro: {
    titulo: "Ancestro dracónico",
    ayuda: "El dragón de tu linaje: define el tipo de daño de tus poderes.",
    tipo: "rasgo",
    prefijo: "Ancestro dracónico",
    opciones: [
      ["Negro", "ácido"],
      ["Azul", "relámpago"],
      ["Latón", "fuego"],
      ["Bronce", "relámpago"],
      ["Cobre", "ácido"],
      ["Oro", "fuego"],
      ["Verde", "veneno"],
      ["Rojo", "fuego"],
      ["Plata", "frío"],
      ["Blanco", "frío"],
    ].map(([nombre, danio]) => ({ nombre: nombre!, texto: `daño de ${danio}` })),
  },
  presa: {
    titulo: "Presa del cazador",
    ayuda: "Tu técnica para cazar.",
    tipo: "rasgo",
    prefijo: "Presa del cazador",
    opciones: [
      { nombre: "Asesino de colosos", texto: "+1d8 de daño a quien ya está herido, una vez por turno" },
      { nombre: "Azote de gigantes", texto: "con tu reacción, atacás a uno Grande o mayor que te ataque" },
      { nombre: "Rompehordas", texto: "un ataque más a otra criatura pegada a tu objetivo" },
    ],
  },
  tacticas: {
    titulo: "Tácticas defensivas",
    ayuda: "Cómo te cuidás en el combate.",
    tipo: "rasgo",
    prefijo: "Tácticas defensivas",
    opciones: [
      { nombre: "Escapar de la horda", texto: "los ataques de oportunidad contra vos tienen desventaja" },
      { nombre: "Defensa contra ataques múltiples", texto: "+4 a la CA contra quien ya te pegó en su turno" },
      { nombre: "Voluntad de acero", texto: "ventaja contra el miedo" },
    ],
  },
  multiple: {
    titulo: "Ataque múltiple",
    ayuda: "Cómo atacás a varios a la vez.",
    tipo: "rasgo",
    prefijo: "Ataque múltiple",
    opciones: [
      {
        nombre: "Descarga",
        texto: "un ataque a distancia contra cada criatura en 10 pies alrededor de un punto",
      },
      { nombre: "Ataque giratorio", texto: "un ataque cuerpo a cuerpo contra cada uno a tu alcance" },
    ],
  },
  superior: {
    titulo: "Defensa superior del cazador",
    ayuda: "Tu mejor defensa.",
    tipo: "rasgo",
    prefijo: "Defensa superior",
    opciones: [
      { nombre: "Evasión", texto: "si pasás la salvación de Destreza no recibís daño" },
      { nombre: "Mantenerse firme", texto: "si te fallan, el ataque puede ir a otro" },
      { nombre: "Esquiva asombrosa", texto: "con tu reacción, un golpe te hace la mitad" },
    ],
  },
};

type PorNivel = Record<number, [id: string, cuantos: number][]>;

/** Qué se elige en cada nivel de cada clase (las del nivel 1 van en la creación). */
export const ELECCIONES_DE_CLASE: Partial<Record<Clase, PorNivel>> = {
  bardo: { 3: [["pericia", 2]], 10: [["pericia", 2]] },
  brujo: {
    2: [["invocacion", 2]],
    3: [["pacto", 1]],
    5: [["invocacion", 1]],
    7: [["invocacion", 1]],
    9: [["invocacion", 1]],
    12: [["invocacion", 1]],
    15: [["invocacion", 1]],
    18: [["invocacion", 1]],
  },
  explorador: {
    2: [["estilo_explorador", 1]],
    6: [
      ["enemigo", 1],
      ["terreno", 1],
    ],
    10: [["terreno", 1]],
    14: [["enemigo", 1]],
  },
  hechicero: { 3: [["metamagia", 2]], 10: [["metamagia", 1]], 17: [["metamagia", 1]] },
  paladin: { 2: [["estilo_paladin", 1]] },
  picaro: { 6: [["pericia", 2]] },
};

/** Qué se elige al sumar la clase en su nivel 1 (multiclase). */
const ELECCIONES_AL_SUMAR: Partial<Record<Clase, [id: string, cuantos: number][]>> = {
  bardo: [["habilidad_bardo", 1]],
  explorador: [
    ["habilidad_explorador", 1],
    ["enemigo", 1],
    ["terreno", 1],
  ],
  guerrero: [["estilo_guerrero", 1]],
  picaro: [
    ["habilidad_picaro", 1],
    ["pericia", 2],
  ],
};

/** Qué se elige con la subclase del SRD en cada nivel. */
export const ELECCIONES_DE_SUBCLASE: Partial<Record<Clase, PorNivel>> = {
  bardo: { 3: [["competencias_saber", 3]] },
  druida: { 3: [["tierra", 1]] },
  explorador: { 3: [["presa", 1]], 7: [["tacticas", 1]], 11: [["multiple", 1]], 15: [["superior", 1]] },
  guerrero: { 10: [["estilo_guerrero", 1]] },
  hechicero: { 1: [["ancestro", 1]] },
};

/** Lo que ya tiene el personaje, para no repetir y para los requisitos. */
export interface EstadoElecciones {
  competencias: readonly string[];
  rasgos: readonly string[];
  /** Los nombres de los trucos que sabe. */
  trucos: readonly string[];
}

export interface Pendiente {
  id: string;
  titulo: string;
  ayuda: string;
  cuantos: number;
  /** `valor` es lo que se manda al elegir; `nombre` y `texto`, lo que se muestra. */
  opciones: { valor: string; nombre: string; texto: string }[];
}

const habilidades = Object.keys(HABILIDADES) as Habilidad[];
const anotado = (prefijo: string, nombre: string) => `${prefijo}: ${nombre}`;

/** Las opciones que le quedan al personaje para esa elección, con los requisitos cumplidos. */
function opcionesDe(id: string, nivel: number, e: EstadoElecciones): Pendiente["opciones"] {
  const c = CATALOGO_ELECCIONES[id]!;
  if (c.tipo === "pericia")
    return habilidades
      .filter((h) => e.competencias.includes(`habilidad:${h}`) && !e.competencias.includes(`pericia:${h}`))
      .map((h) => ({ valor: h, nombre: NOMBRE_HABILIDAD[h], texto: "" }));
  if (c.tipo === "habilidad")
    return habilidades
      .filter((h) => !e.competencias.includes(`habilidad:${h}`) && (!c.de || c.de.includes(h)))
      .map((h) => ({ valor: h, nombre: NOMBRE_HABILIDAD[h], texto: "" }));
  return c.opciones
    .filter(
      (o) =>
        !e.rasgos.some((r) => r.startsWith(anotado(c.prefijo, o.nombre))) &&
        (o.nivel ?? 0) <= nivel &&
        (!o.pacto || e.rasgos.some((r) => r.startsWith(anotado(PACTO, o.pacto!)))) &&
        (!o.truco || e.trucos.includes(o.truco)),
    )
    .map((o) => ({ valor: o.nombre, nombre: o.nombre, texto: o.texto }));
}

const pendientes = (ids: [string, number][], nivel: number, e: EstadoElecciones): Pendiente[] =>
  ids
    .map(([id, cuantos]) => {
      const c = CATALOGO_ELECCIONES[id]!;
      const opciones = opcionesDe(id, nivel, e);
      // Si quedan menos opciones que las que pide (ya sabe casi todo), alcanza con las que hay.
      return { id, titulo: c.titulo, ayuda: c.ayuda, cuantos: Math.min(cuantos, opciones.length), opciones };
    })
    .filter((x) => x.cuantos > 0);

/** Lo que se elige por la clase al llegar a `nivel` (el 1, al sumarla). */
export const eleccionesDeClase = (clase: Clase, nivel: number, e: EstadoElecciones) =>
  pendientes(
    (nivel === 1 ? ELECCIONES_AL_SUMAR[clase] : ELECCIONES_DE_CLASE[clase]?.[nivel]) ?? [],
    nivel,
    e,
  );

/** Lo que se elige por la subclase del SRD en `nivel` (o en todos hasta `nivel`, si la elige recién ahora). */
export function eleccionesDeSubclase(clase: Clase, nivel: number, recien: boolean, e: EstadoElecciones) {
  const deSubclase = ELECCIONES_DE_SUBCLASE[clase] ?? {};
  const ids = recien
    ? Object.entries(deSubclase)
        .filter(([n]) => Number(n) <= nivel)
        .flatMap(([, x]) => x)
    : (deSubclase[nivel] ?? []);
  return pendientes(ids, nivel, e);
}

/** Aplica lo elegido: valida contra las opciones y devuelve los rasgos y competencias nuevos. */
export function aplicarElecciones(pendientes: Pendiente[], elegido: Record<string, string[]> = {}) {
  const rasgos: string[] = [];
  const competencias: string[] = [];
  for (const p of pendientes) {
    const valores = [...new Set(elegido[p.id] ?? [])];
    if (valores.length !== p.cuantos) throw new ErrorReglas(`${p.titulo}: elegí ${p.cuantos}.`);
    for (const v of valores) {
      const o = p.opciones.find((x) => x.valor === v);
      if (!o) throw new ErrorReglas(`${p.titulo}: "${v}" no es una opción.`);
      const c = CATALOGO_ELECCIONES[p.id]!;
      if (c.tipo === "pericia") competencias.push(`pericia:${v}`);
      else if (c.tipo === "habilidad") competencias.push(`habilidad:${v}`);
      else {
        rasgos.push(o.texto ? `${anotado(c.prefijo, o.nombre)} (${o.texto})` : anotado(c.prefijo, o.nombre));
        competencias.push(...(c.opciones.find((x) => x.nombre === v)!.da ?? []));
      }
    }
  }
  return { rasgos, competencias };
}
