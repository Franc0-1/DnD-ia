import { ErrorReglas } from "./azar";
import { ARMAS } from "./armas";
import type { Clase } from "./clases";
import { CLASES_INICIALES } from "./creacion";
import { DE_ARTESANO } from "./equipo-inicial";
import { ATRIBUTOS, HABILIDADES, type Atributo, type Habilidad } from "./ficha";
import type { Eleccion, Subclase } from "./subclases";
import { NOMBRE_ATRIBUTO, NOMBRE_CLASE, NOMBRE_HABILIDAD } from "./textos";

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
  | { tipo: "habilidad"; de?: Habilidad[] | null }
  /** Competencia y pericia a la vez. */
  | { tipo: "experto"; de: Habilidad[] }
  /** Conjuros del catálogo (los filtra `faltantesDe`, que lo conoce). `prefijo`: cómo queda anotado cuáles fueron. */
  | { tipo: "truco" | "conjuro"; prefijo?: string };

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

/** Opciones que son solo un nombre. */
const nombres = (lista: readonly string[]): Opcion[] => lista.map((nombre) => ({ nombre, texto: "" }));

const TERRENOS = ["Ártico", "Costa", "Desierto", "Bosque", "Pradera", "Montaña", "Pantano", "Infraoscuridad"];
const PACTO = "Don del pacto";
const DRAGONES: Opcion[] = [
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
].map(([nombre, danio]) => ({ nombre: nombre!, texto: `daño de ${danio}` }));
const IDIOMAS = nombres([
  ...["Enano", "Élfico", "Gigante", "Gnomo", "Goblin", "Mediano", "Orco"],
  ...[
    "Abisal",
    "Celestial",
    "Dracónico",
    "Habla profunda",
    "Infernal",
    "Infracomún",
    "Primordial",
    "Silvano",
  ],
]);

const CLASES_CON_LISTA: Clase[] = ["bardo", "brujo", "clerigo", "druida", "hechicero", "mago"];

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
    opciones: DRAGONES,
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
  habilidades_semielfo: {
    titulo: "Versátil con habilidades",
    ayuda: "Por ser semielfo sabés dos habilidades más, las que quieras.",
    tipo: "habilidad",
  },
  habilidades_habilidoso: {
    titulo: "Habilidoso",
    ayuda: "Tres habilidades nuevas, por tu dote.",
    tipo: "habilidad",
  },
  linaje: {
    titulo: "Linaje dracónico",
    ayuda: "El dragón del que descendés: define tu aliento y el daño que resistís.",
    tipo: "rasgo",
    prefijo: "Linaje dracónico",
    opciones: DRAGONES,
  },
  truco_elfo: {
    titulo: "Truco de elfo",
    ayuda: "Por ser alto elfo sabés un truco de mago.",
    tipo: "truco",
    prefijo: "Truco de elfo",
  },
  bendicion_conocimiento: {
    titulo: "Bendiciones del conocimiento",
    ayuda: "En estas habilidades pasás a ser competente, y tu bono cuenta doble.",
    tipo: "experto",
    de: ["arcanos", "historia", "naturaleza", "religion"],
  },
  idioma_conocimiento: {
    titulo: "Idiomas de tu dominio",
    ayuda: "Dos idiomas que tu dios te enseñó.",
    tipo: "rasgo",
    prefijo: "Idioma",
    opciones: IDIOMAS,
  },
  idioma_linguista: {
    titulo: "Lingüista",
    ayuda: "Tres idiomas que estudiaste.",
    tipo: "rasgo",
    prefijo: "Idioma",
    opciones: IDIOMAS,
  },
  acolito_habilidad: {
    titulo: "Acólito de la naturaleza",
    ayuda: "Una habilidad de quien vive cerca de lo salvaje.",
    tipo: "habilidad",
    de: ["trato_animales", "naturaleza", "supervivencia"],
  },
  acolito_truco: {
    titulo: "Truco de acólito",
    ayuda: "Un truco de druida, por tu dominio.",
    tipo: "truco",
    prefijo: "Truco de acólito",
  },
  truco_tierra: {
    titulo: "Truco del círculo",
    ayuda: "Un truco de druida más, por tu círculo.",
    tipo: "truco",
    prefijo: "Truco del círculo",
  },
  truco_ilusion: {
    titulo: "Truco de ilusionista",
    ayuda: "Ya sabías Ilusión menor: elegí otro truco de mago.",
    tipo: "truco",
    prefijo: "Truco de ilusionista",
  },
  trucos_arcano: {
    titulo: "Trucos de mago",
    ayuda: "Los trucos que aprendés por tu subclase.",
    tipo: "truco",
    prefijo: "Trucos arcanos",
  },
  trucos_tomo: {
    titulo: "Trucos del tomo",
    ayuda: "Tres trucos de cualquier clase, escritos en el libro de tu patrón.",
    tipo: "truco",
    prefijo: "Trucos del tomo",
  },
  conjuros_arcanos: {
    titulo: "Conjuros de tu subclase",
    ayuda: "Conjuros de mago de las dos escuelas de tu subclase.",
    tipo: "conjuro",
  },
  conjuros_arcanos_libres: {
    titulo: "Conjuros de mago de cualquier escuela",
    ayuda: "En algunos niveles podés elegir de toda la lista del mago.",
    tipo: "conjuro",
  },
  secretos_saber: {
    titulo: "Secretos mágicos adicionales",
    ayuda: "Dos conjuros de cualquier clase, por tu colegio.",
    tipo: "conjuro",
    prefijo: "Secretos elegidos",
  },
  totem: {
    titulo: "Espíritu tótem",
    ayuda: "El animal que te protege en furia.",
    tipo: "rasgo",
    prefijo: "Tótem",
    opciones: [
      { nombre: "Oso", texto: "en furia resistís todo el daño menos el psíquico" },
      {
        nombre: "Águila",
        texto: "en furia, te atacan de oportunidad con desventaja y corrés con la adicional",
      },
      { nombre: "Lobo", texto: "en furia, tus aliados atacan con ventaja a los que tenés a 5 pies" },
    ],
  },
  aspecto: {
    titulo: "Aspecto de la bestia",
    ayuda: "Un don de animal que tenés siempre. Puede ser otro que el de tu tótem.",
    tipo: "rasgo",
    prefijo: "Aspecto",
    opciones: [
      { nombre: "Oso", texto: "cargás el doble y tenés ventaja para empujar, levantar o romper" },
      { nombre: "Águila", texto: "ves a una milla con detalle, y la poca luz no te molesta" },
      { nombre: "Lobo", texto: "rastreás viajando rápido y te movés en silencio a paso normal" },
    ],
  },
  sintonia: {
    titulo: "Sintonía totémica",
    ayuda: "El poder mayor de tu animal en furia.",
    tipo: "rasgo",
    prefijo: "Sintonía",
    opciones: [
      { nombre: "Oso", texto: "en furia, los enemigos a 5 pies atacan con desventaja a los demás" },
      { nombre: "Águila", texto: "en furia volás a tu velocidad, por ratos" },
      { nombre: "Lobo", texto: "en furia, al pegar tumbás con la adicional a uno Grande o menor" },
    ],
  },
  maniobra: {
    titulo: "Maniobras",
    ayuda: "Trucos de pelea: cada uno gasta un dado de superioridad.",
    tipo: "rasgo",
    prefijo: "Maniobra",
    opciones: [
      { nombre: "Alentar", texto: "adicional: un aliado gana PV temporales (el dado + tu Carisma)" },
      { nombre: "Ataque amenazante", texto: "+dado al daño; si falla Sabiduría, queda asustado" },
      { nombre: "Ataque de arremetida", texto: "5 pies más de alcance y +dado al daño" },
      { nombre: "Ataque de barrido", texto: "otro enemigo al lado recibe el dado de daño" },
      { nombre: "Ataque de derribo", texto: "+dado al daño; si falla Fuerza, cae" },
      { nombre: "Ataque de desarme", texto: "+dado al daño; si falla Fuerza, suelta lo que tiene" },
      { nombre: "Ataque de empujón", texto: "+dado al daño; si falla Fuerza, lo empujás 15 pies" },
      { nombre: "Ataque de precisión", texto: "sumás el dado a la tirada de ataque" },
      {
        nombre: "Ataque de provocación",
        texto: "+dado al daño; si falla Sabiduría, ataca a los demás con desventaja",
      },
      { nombre: "Ataque en finta", texto: "adicional: ventaja en tu próximo ataque, y +dado al daño" },
      { nombre: "Ataque táctico", texto: "+dado al daño; un aliado se mueve con su reacción" },
      { nombre: "Contraataque", texto: "reacción: si te fallan de cerca, atacás con +dado al daño" },
      { nombre: "Golpe de distracción", texto: "+dado al daño; el próximo que lo ataque tiene ventaja" },
      { nombre: "Juego de piernas evasivo", texto: "sumás el dado a tu CA mientras te movés" },
      { nombre: "Ordenar ataque", texto: "dejás un ataque: un aliado ataca con su reacción y +dado" },
      { nombre: "Parada", texto: "reacción: el daño de cerca baja el dado + tu Destreza" },
    ],
  },
  herramienta_guerra: {
    titulo: "Estudiante de guerra",
    ayuda: "Unas herramientas de artesano que aprendés a usar.",
    tipo: "rasgo",
    prefijo: "Herramientas",
    opciones: nombres(DE_ARTESANO),
  },
  disciplina: {
    titulo: "Disciplina elemental",
    ayuda: "Un poder de los elementos: cada uno gasta puntos de ki. Algunos piden un nivel.",
    tipo: "rasgo",
    prefijo: "Disciplina",
    opciones: [
      { nombre: "Barrido de cenizas", texto: "2 de ki: Manos ardientes" },
      {
        nombre: "Fauces de la serpiente de fuego",
        texto: "1 de ki: tus golpes llegan 10 pies más y son de fuego",
      },
      { nombre: "Forma del río que fluye", texto: "1 de ki: movés y congelás el agua" },
      { nombre: "Ímpetu del vendaval", texto: "2 de ki: Ráfaga de viento" },
      { nombre: "Látigo de agua", texto: "2 de ki: 3d10 y lo tumbás o lo atraés 25 pies (Destreza)" },
      { nombre: "Puño del aire indómito", texto: "2 de ki: 3d10, lo empujás 20 pies y cae (Fuerza)" },
      { nombre: "Puño de los cuatro truenos", texto: "2 de ki: Onda atronadora" },
      { nombre: "Gong de la cumbre", texto: "5 de ki: Estallar", nivel: 6 },
      { nombre: "Presa del viento del norte", texto: "3 de ki: Inmovilizar persona", nivel: 6 },
      { nombre: "Cabalgar el viento", texto: "4 de ki: Volar, sobre vos", nivel: 11 },
      { nombre: "Llamas del fénix", texto: "4 de ki: Bola de fuego", nivel: 11 },
      { nombre: "Postura de niebla", texto: "4 de ki: Forma gaseosa, sobre vos", nivel: 11 },
      { nombre: "Aliento del invierno", texto: "6 de ki: Cono de frío", nivel: 17 },
      { nombre: "Defensa de la montaña eterna", texto: "5 de ki: Piel pétrea", nivel: 11 },
      { nombre: "Ola de la tierra rodante", texto: "6 de ki: Muro de piedra", nivel: 17 },
      { nombre: "Río del fuego hambriento", texto: "5 de ki: Muro de fuego", nivel: 17 },
    ],
  },
  piedra: {
    titulo: "Piedra del transmutador",
    ayuda: "El beneficio de tu piedra. Lo podés cambiar con el DM cuando lances una transmutación.",
    tipo: "rasgo",
    prefijo: "Piedra",
    opciones: [
      { nombre: "Visión en la oscuridad", texto: "60 pies" },
      { nombre: "Velocidad", texto: "+10 pies" },
      { nombre: "Constitución", texto: "competencia en salvaciones de Constitución" },
      ...["ácido", "frío", "fuego", "relámpago", "trueno"].map((d) => ({
        nombre: `Resistencia al ${d}`,
        texto: "te hace la mitad",
      })),
    ],
  },
  elemento: {
    titulo: "Adepto elemental",
    ayuda: "Tus conjuros de este daño ignoran la resistencia, y cada 1 en los dados cuenta como 2.",
    tipo: "rasgo",
    prefijo: "Elemento",
    opciones: nombres(["Ácido", "Frío", "Fuego", "Relámpago", "Trueno"]),
  },
  armas_experto: {
    titulo: "Experto en armas",
    ayuda: "Cuatro armas que aprendés a usar.",
    tipo: "rasgo",
    prefijo: "Arma que dominás",
    opciones: nombres(ARMAS.map((a) => a.nombre)),
  },
  iniciado: {
    titulo: "Iniciado en la magia",
    ayuda: "La clase de la que aprendés dos trucos y un conjuro. Después elegís cuáles.",
    tipo: "rasgo",
    prefijo: "Iniciado en la magia",
    opciones: nombres(CLASES_CON_LISTA.map((c) => NOMBRE_CLASE[c])),
  },
  iniciado_trucos: {
    titulo: "Trucos de iniciado",
    ayuda: "Dos trucos de la clase que elegiste.",
    tipo: "truco",
    prefijo: "Trucos de iniciado",
  },
  iniciado_conjuro: {
    titulo: "Conjuro de iniciado",
    ayuda: "Un conjuro de nivel 1 que lanzás una vez por descanso largo sin gastar espacio.",
    tipo: "conjuro",
    prefijo: "Conjuro de iniciado",
  },
  ritualista: {
    titulo: "Ritualista",
    ayuda: "La clase de tu libro de rituales. Después elegís cuáles.",
    tipo: "rasgo",
    prefijo: "Ritualista",
    opciones: nombres(CLASES_CON_LISTA.map((c) => NOMBRE_CLASE[c])),
  },
  ritualista_conjuros: {
    titulo: "Rituales de tu libro",
    ayuda:
      "Dos conjuros de nivel 1 que lanzás solo como rituales (tardan 10 minutos más, sin gastar espacio).",
    tipo: "conjuro",
    prefijo: "Rituales del libro",
  },
  truco_francotirador: {
    titulo: "Truco de francotirador",
    ayuda: "Un truco que pega con una tirada de ataque.",
    tipo: "truco",
    prefijo: "Truco de francotirador",
  },
};

/** Cómo empieza cada rasgo que anota qué conjuros se eligieron por él. */
export const PREFIJOS_DE_CONJUROS = Object.values(CATALOGO_ELECCIONES).flatMap((c) =>
  (c.tipo === "truco" || c.tipo === "conjuro") && c.prefijo ? [c.prefijo] : [],
);

/** Lo que se elige con cada dote, además del +1 a un atributo. */
export const ELECCIONES_DE_DOTE: Record<string, Eleccion[]> = {
  "Adepto elemental": [["elemento", 1]],
  "Adepto marcial": [["maniobra", 2]],
  "Experto en armas": [["armas_experto", 4]],
  "Francotirador de conjuros": [["truco_francotirador", 1]],
  Habilidoso: [["habilidades_habilidoso", 3]],
  "Iniciado en la magia": [["iniciado", 1]],
  Lingüista: [["idioma_linguista", 3]],
  Ritualista: [["ritualista", 1]],
};
/** Las dotes que suben 1 un atributo, y cuál se puede elegir. */
export const ATRIBUTO_DE_DOTE: Record<string, readonly Atributo[]> = {
  Actor: ["car"],
  "Alborotador de taberna": ["fue", "con"],
  Atleta: ["fue", "des"],
  Duro: ["con"],
  "Experto en armadura pesada": ["fue"],
  "Experto en armas": ["fue", "des"],
  "Fuertemente acorazado": ["fue"],
  "Ligeramente acorazado": ["fue", "des"],
  Lingüista: ["intel"],
  "Mente aguda": ["intel"],
  "Moderadamente acorazado": ["fue", "des"],
  Observador: ["intel", "sab"],
  Resistente: ATRIBUTOS,
};

/** El +1 que trae una dote. Resistente, además, da la competencia en esa salvación. */
export const mejoraDeDote = (dote: string, atributos: Record<Atributo, number>): Pendiente => {
  const opciones = ATRIBUTO_DE_DOTE[dote]!.filter((a) => atributos[a] < 20).map((a) => ({
    valor: a as string,
    nombre: NOMBRE_ATRIBUTO[a],
    texto: `pasa de ${atributos[a]} a ${atributos[a] + 1}`,
    ...(dote === "Resistente" && { da: [`salvacion:${a}`] }),
  }));
  return {
    id: `dote:${dote}`,
    titulo: `${dote}: +1 a un atributo`,
    ayuda:
      dote === "Resistente"
        ? "Sube 1 y pasás a ser competente en sus salvaciones."
        : "Lo que mejora tu dote.",
    tipo: "atributo",
    prefijo: `Mejora de ${dote}`,
    cuantos: Math.min(1, opciones.length),
    opciones,
  };
};

type PorNivel = Record<number, Eleccion[]>;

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
const ELECCIONES_AL_SUMAR: Partial<Record<Clase, Eleccion[]>> = {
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

/** Qué se elige en el nivel 1 de la clase con la que se empieza (el pícaro ya elige sus pericias al crearlo). */
const ELECCIONES_AL_EMPEZAR: Partial<Record<Clase, Eleccion[]>> = {
  explorador: [
    ["enemigo", 1],
    ["terreno", 1],
  ],
  guerrero: [["estilo_guerrero", 1]],
  picaro: [["pericia", 2]],
};

/** Todo lo que se eligió, o se debería haber elegido, por una clase hasta ese nivel. */
export const eleccionesHasta = (clase: Clase, nivel: number, esLaPrimera: boolean): Eleccion[] => [
  ...((esLaPrimera ? ELECCIONES_AL_EMPEZAR : ELECCIONES_AL_SUMAR)[clase] ?? []),
  ...hasta(ELECCIONES_DE_CLASE[clase], nivel),
];
export const hasta = (x: PorNivel | undefined, nivel: number): Eleccion[] =>
  Object.entries(x ?? {})
    .filter(([n]) => Number(n) <= nivel)
    .flatMap(([, lista]) => lista);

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
  /** Qué se hace con lo elegido. */
  tipo: Tipo["tipo"] | "atributo" | "subclase";
  prefijo?: string;
  /** De qué clase es (la subclase que falta, o por cuál se sabe un conjuro). */
  clase?: Clase;
  /** `valor` es lo que se manda al elegir; `nombre` y `texto`, lo que se muestra; `da`, competencias que suma. */
  opciones: { valor: string; nombre: string; texto: string; da?: string[] }[];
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
  if (c.tipo === "habilidad" || c.tipo === "experto")
    return habilidades
      .filter(
        (h) =>
          (!c.de || c.de.includes(h)) &&
          !e.competencias.includes(`${c.tipo === "experto" ? "pericia" : "habilidad"}:${h}`),
      )
      .map((h) => ({ valor: h, nombre: NOMBRE_HABILIDAD[h], texto: "" }));
  if (c.tipo !== "rasgo") return [];
  return c.opciones
    .filter(
      (o) =>
        !e.rasgos.some((r) => r.startsWith(anotado(c.prefijo, o.nombre))) &&
        (o.nivel ?? 0) <= nivel &&
        (!o.pacto || e.rasgos.some((r) => r.startsWith(anotado(PACTO, o.pacto!)))) &&
        (!o.truco || e.trucos.includes(o.truco)),
    )
    .map((o) => ({ valor: o.nombre, nombre: o.nombre, texto: o.texto, ...(o.da && { da: o.da }) }));
}

/** Una elección lista para mostrar. `opciones`: las de conjuros, que no están en el catálogo de elecciones. */
export function pendiente(
  [id, cuantos]: Eleccion,
  nivel: number,
  e: EstadoElecciones,
  opciones = opcionesDe(id, nivel, e),
): Pendiente {
  const c = CATALOGO_ELECCIONES[id]!;
  return {
    id,
    titulo: c.titulo,
    ayuda: c.ayuda,
    tipo: c.tipo,
    ...("prefijo" in c && c.prefijo && { prefijo: c.prefijo }),
    // Si quedan menos opciones que las que pide (ya sabe casi todo), alcanza con las que hay.
    cuantos: Math.min(cuantos, opciones.length),
    opciones,
  };
}
const pendientes = (ids: Eleccion[], nivel: number, e: EstadoElecciones): Pendiente[] =>
  ids.map((x) => pendiente(x, nivel, e)).filter((x) => x.cuantos > 0);

/** Lo que se elige por la clase al llegar a `nivel` (el 1, al sumarla). */
export const eleccionesDeClase = (clase: Clase, nivel: number, e: EstadoElecciones) =>
  pendientes(
    (nivel === 1 ? ELECCIONES_AL_SUMAR[clase] : ELECCIONES_DE_CLASE[clase]?.[nivel]) ?? [],
    nivel,
    e,
  );

/**
 * Lo que se elige por la subclase en `nivel` (o en todos hasta `nivel`, si la elige recién ahora). Los conjuros van
 * aparte: los pide la ficha después (faltantesDe).
 */
export const eleccionesDeSubclase = (s: Subclase, nivel: number, recien: boolean, e: EstadoElecciones) =>
  pendientes(recien ? hasta(s.elecciones, nivel) : (s.elecciones?.[nivel] ?? []), nivel, e);

/**
 * Aplica lo elegido: valida contra las opciones y devuelve lo nuevo. Con `parcial`, lo que no se eligió queda para
 * después.
 */
export function aplicarElecciones(
  pendientes: Pendiente[],
  elegido: Record<string, string[]> = {},
  parcial = false,
) {
  const rasgos: string[] = [];
  const competencias: string[] = [];
  const conjuros: { nombre: string; truco: boolean; clase?: Clase }[] = [];
  const atributos: Atributo[] = [];
  const subclases: { clase: Clase; subclase: string }[] = [];
  for (const p of pendientes) {
    const valores = [...new Set(elegido[p.id] ?? [])];
    if (parcial && !valores.length) continue;
    if (valores.length !== p.cuantos) throw new ErrorReglas(`${p.titulo}: elegí ${p.cuantos}.`);
    for (const v of valores) {
      const o = p.opciones.find((x) => x.valor === v);
      if (!o) throw new ErrorReglas(`${p.titulo}: "${v}" no es una opción.`);
      competencias.push(...(o.da ?? []));
      if (p.tipo === "pericia" || p.tipo === "experto") competencias.push(`pericia:${v}`);
      if (p.tipo === "habilidad" || p.tipo === "experto") competencias.push(`habilidad:${v}`);
      if (p.tipo === "truco" || p.tipo === "conjuro")
        conjuros.push({ nombre: v, truco: p.tipo === "truco", clase: p.clase });
      if (p.tipo === "atributo") atributos.push(v as Atributo);
      if (p.tipo === "subclase") subclases.push({ clase: p.clase!, subclase: v });
      if (p.tipo === "rasgo")
        rasgos.push(
          o.texto ? `${anotado(p.prefijo!, o.nombre)} (${o.texto})` : anotado(p.prefijo!, o.nombre),
        );
    }
    // Queda anotado de dónde salió: así no se vuelve a pedir.
    if (p.prefijo && p.tipo !== "rasgo")
      rasgos.push(
        anotado(p.prefijo, valores.map((v) => p.opciones.find((x) => x.valor === v)!.nombre).join(", ")),
      );
  }
  return { rasgos, competencias, conjuros, atributos, subclases };
}
