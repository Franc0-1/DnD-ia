import type { Clase } from "./clases";
import type { Atributo } from "./ficha";
import type { Subclase } from "./subclases";

/**
 * Lo que gana cada clase al subir de nivel, del SRD 5.1 (CC BY 4.0): nombres de los rasgos con un resumen propio,
 * corto, para quien no sabe las reglas. La mejora de atributos va aparte (mejoraEnNivel), igual que la subclase.
 * Las elecciones que traen algunos rasgos (pericia, estilo de combate, invocaciones...) están en elecciones.ts.
 */
export const RASGOS_DE_CLASE: Record<Clase, Record<number, string[]>> = {
  barbaro: {
    2: [
      "Ataque temerario: atacás con ventaja, pero hasta tu próximo turno te atacan con ventaja",
      "Sentido del peligro: ventaja en salvaciones de Destreza contra lo que ves venir",
    ],
    3: ["Furia: ahora 3 usos por descanso largo"],
    5: [
      "Ataque extra: atacás dos veces con la acción Atacar",
      "Movimiento rápido: +10 pies sin armadura pesada",
    ],
    6: ["Furia: 4 usos por descanso largo"],
    7: ["Instinto salvaje: ventaja en la iniciativa"],
    9: ["Crítico brutal: un dado de daño más en los críticos", "Furia: +3 al daño"],
    11: ["Furia implacable: si caés a 0 PV en furia, una salvación de Constitución te deja en 1"],
    12: ["Furia: 5 usos por descanso largo"],
    13: ["Crítico brutal: dos dados de daño más en los críticos"],
    15: ["Furia persistente: la furia solo termina si caés inconsciente o la cortás vos"],
    16: ["Furia: +4 al daño"],
    17: ["Crítico brutal: tres dados de daño más en los críticos", "Furia: 6 usos por descanso largo"],
    18: ["Poder indómito: si una prueba de Fuerza sale menos que tu Fuerza, usás tu Fuerza"],
    20: ["Campeón primigenio: +4 a Fuerza y Constitución (hasta 24) y furia sin límite de usos"],
  },
  bardo: {
    2: [
      "Polivalente: sumás la mitad de tu competencia a las pruebas en las que no sos competente",
      "Canción de descanso: en un descanso corto, el grupo recupera 1d6 PV más",
    ],
    3: ["Pericia: en dos habilidades tu bono de competencia cuenta doble"],
    5: [
      "Inspiración bárdica: ahora es un d8",
      "Fuente de inspiración: la inspiración vuelve también con el descanso corto",
    ],
    6: [
      "Contraencantamiento: tu música da ventaja contra el miedo y los encantamientos a los que están cerca",
    ],
    9: ["Canción de descanso: ahora 1d8"],
    10: [
      "Inspiración bárdica: ahora es un d10",
      "Pericia: dos habilidades más",
      "Secretos mágicos: dos conjuros nuevos de cualquier clase",
    ],
    13: ["Canción de descanso: ahora 1d10"],
    14: ["Secretos mágicos: dos conjuros nuevos más de cualquier clase"],
    15: ["Inspiración bárdica: ahora es un d12"],
    17: ["Canción de descanso: ahora 1d12"],
    18: ["Secretos mágicos: dos conjuros nuevos más de cualquier clase"],
    20: ["Inspiración superior: si tirás iniciativa sin inspiración, recuperás una"],
  },
  brujo: {
    2: [
      "Invocaciones sobrenaturales: 2 poderes de tu patrón",
      "Magia de pacto: 2 espacios de conjuro por descanso corto",
    ],
    3: ["Don del pacto: cadena, filo o tomo"],
    5: ["Invocaciones sobrenaturales: 3"],
    7: ["Invocaciones sobrenaturales: 4"],
    9: ["Invocaciones sobrenaturales: 5"],
    11: ["Arcano místico: un conjuro de nivel 6, una vez por descanso largo", "Magia de pacto: 3 espacios"],
    12: ["Invocaciones sobrenaturales: 6"],
    13: ["Arcano místico: un conjuro de nivel 7"],
    15: ["Arcano místico: un conjuro de nivel 8", "Invocaciones sobrenaturales: 7"],
    17: ["Arcano místico: un conjuro de nivel 9", "Magia de pacto: 4 espacios"],
    18: ["Invocaciones sobrenaturales: 8"],
    20: ["Maestro sobrenatural: una vez por descanso largo recuperás tus espacios en un minuto"],
  },
  clerigo: {
    2: ["Canalizar divinidad: una vez por descanso; Expulsar muertos vivientes los hace huir"],
    5: ["Destruir muertos vivientes: los de VD 1/2 o menos que expulses se deshacen"],
    6: ["Canalizar divinidad: dos veces por descanso"],
    8: ["Destruir muertos vivientes: hasta VD 1"],
    10: ["Intervención divina: pedile ayuda a tu dios; responde si sacás tu nivel o menos en un d100"],
    11: ["Destruir muertos vivientes: hasta VD 2"],
    14: ["Destruir muertos vivientes: hasta VD 3"],
    17: ["Destruir muertos vivientes: hasta VD 4"],
    18: ["Canalizar divinidad: tres veces por descanso"],
    20: ["Intervención divina mejorada: tu dios responde siempre"],
  },
  druida: {
    2: ["Forma salvaje: dos veces por descanso te convertís en una bestia de VD 1/4 (sin volar ni nadar)"],
    4: ["Forma salvaje: bestias de VD 1/2 que nadan"],
    8: ["Forma salvaje: bestias de VD 1 que vuelan"],
    18: [
      "Cuerpo atemporal: envejecés diez veces más lento",
      "Conjuros de bestia: lanzás conjuros en forma salvaje",
    ],
    20: ["Archidruida: forma salvaje sin límite de usos"],
  },
  explorador: {
    2: [
      "Estilo de combate: tu forma de pelear",
      "Lanzamiento de conjuros: empezás a lanzar conjuros de explorador",
    ],
    3: ["Conciencia primigenia: gastás un espacio para sentir si hay ciertas criaturas cerca"],
    5: ["Ataque extra: atacás dos veces con la acción Atacar"],
    6: ["Enemigo predilecto y Explorador nato: sumás uno más de cada uno"],
    8: ["Zancada por la tierra: el terreno difícil no mágico no te frena"],
    10: ["Explorador nato: otro terreno", "Ocultarse a plena vista: camuflado, +10 a Sigilo si no te movés"],
    14: ["Enemigo predilecto: uno más", "Desvanecerse: te escondés como acción adicional y no te rastrean"],
    18: ["Sentidos salvajes: sabés dónde están las criaturas invisibles a 30 pies"],
    20: [
      "Asesino de enemigos: una vez por turno sumás tu Sabiduría al ataque o al daño contra tu enemigo predilecto",
    ],
  },
  guerrero: {
    2: ["Acción súbita: una vez por descanso, una acción más en tu turno"],
    5: ["Ataque extra: atacás dos veces con la acción Atacar"],
    9: ["Indomable: una vez por descanso largo, repetís una salvación fallada"],
    11: ["Ataque extra: tres ataques con la acción Atacar"],
    13: ["Indomable: dos veces por descanso largo"],
    17: ["Acción súbita: dos veces por descanso", "Indomable: tres veces por descanso largo"],
    20: ["Ataque extra: cuatro ataques con la acción Atacar"],
  },
  hechicero: {
    2: ["Fuente de magia: puntos de hechicería (uno por nivel) para crear espacios de conjuro o metamagia"],
    3: ["Metamagia: dos formas de cambiar tus conjuros"],
    10: ["Metamagia: una forma más"],
    17: ["Metamagia: una forma más"],
    20: ["Restauración hechicera: recuperás 4 puntos de hechicería con el descanso corto"],
  },
  mago: {
    18: ["Dominio de conjuros: un conjuro de nivel 1 y uno de nivel 2 sin gastar espacios"],
    20: ["Conjuros emblemáticos: dos de nivel 3 una vez por descanso corto sin gastar espacios"],
  },
  monje: {
    2: [
      "Ki: puntos de ki (uno por nivel) para Ráfaga de golpes, Defensa paciente y Paso del viento",
      "Movimiento sin armadura: +10 pies",
    ],
    3: ["Desviar proyectiles: frenás el daño de un proyectil con tu reacción y hasta lo devolvés"],
    4: ["Caída lenta: con tu reacción, caés con mucho menos daño"],
    5: [
      "Ataque extra: atacás dos veces con la acción Atacar",
      "Golpe aturdidor: gastás 1 ki y el golpeado puede quedar aturdido",
      "Artes marciales: tu dado es un d6",
    ],
    6: ["Golpes potenciados por ki: tus golpes cuentan como mágicos", "Movimiento sin armadura: +15 pies"],
    7: [
      "Evasión: si pasás la salvación de Destreza no recibís daño",
      "Mente tranquila: cortás un encantamiento o un miedo",
    ],
    10: ["Pureza corporal: inmune a enfermedades y venenos", "Movimiento sin armadura: +20 pies"],
    11: ["Artes marciales: tu dado es un d8"],
    13: ["Lengua del sol y la luna: entendés todos los idiomas y todos te entienden"],
    14: ["Alma de diamante: competencia en todas las salvaciones", "Movimiento sin armadura: +25 pies"],
    15: ["Cuerpo atemporal: no envejecés por magia ni necesitás comer ni beber"],
    17: ["Artes marciales: tu dado es un d10"],
    18: ["Cuerpo vacío: con ki te volvés invisible", "Movimiento sin armadura: +30 pies"],
    20: ["Perfección: si empezás el combate sin ki, recuperás 4"],
  },
  paladin: {
    2: [
      "Estilo de combate: elegí uno con el DM",
      "Lanzamiento de conjuros: empezás a lanzar conjuros de paladín",
      "Castigo divino: gastás un espacio al pegar y sumás 2d8 de daño radiante",
    ],
    3: ["Salud divina: inmune a las enfermedades"],
    5: ["Ataque extra: atacás dos veces con la acción Atacar"],
    6: ["Aura de protección: vos y los aliados a 10 pies suman tu Carisma a las salvaciones"],
    10: ["Aura de coraje: vos y los aliados a 10 pies no se asustan"],
    11: ["Castigo divino mejorado: cada golpe cuerpo a cuerpo suma 1d8 radiante"],
    14: ["Toque purificador: terminás un conjuro sobre vos o un aliado"],
    18: ["Mejoras de aura: tus auras llegan a 30 pies"],
  },
  picaro: {
    2: ["Acción astuta: correr, esquivar o esconderte como acción adicional"],
    3: ["Ataque furtivo: ahora 2d6"],
    5: [
      "Esquiva asombrosa: con tu reacción, el golpe de alguien que ves te hace la mitad",
      "Ataque furtivo: 3d6",
    ],
    6: ["Pericia: dos habilidades más"],
    7: ["Evasión: si pasás la salvación de Destreza no recibís daño", "Ataque furtivo: 4d6"],
    9: ["Ataque furtivo: 5d6"],
    11: [
      "Talento confiable: en tus habilidades competentes, un 9 o menos en el dado cuenta como 10",
      "Ataque furtivo: 6d6",
    ],
    13: ["Ataque furtivo: 7d6"],
    14: ["Sentido ciego: sabés dónde está lo invisible a 10 pies"],
    15: ["Mente escurridiza: competencia en salvaciones de Sabiduría", "Ataque furtivo: 8d6"],
    17: ["Ataque furtivo: 9d6"],
    18: ["Escurridizo: nadie te ataca con ventaja mientras no estés incapacitado"],
    19: ["Ataque furtivo: 10d6"],
    20: ["Golpe de suerte: una vez por descanso, un fallo se vuelve acierto"],
  },
};

/** Los del nivel 1: se anotan al sumar la clase (multiclase); quien empieza en ella ya los tiene en su hoja. */
export const RASGOS_DE_NIVEL_1: Record<Clase, string[]> = {
  barbaro: [
    "Furia: 2 usos por descanso largo; más daño cuerpo a cuerpo y resistencia al daño físico",
    "Defensa sin armadura: sin armadura, tu CA es 10 + Destreza + Constitución",
  ],
  bardo: ["Inspiración bárdica: le das a un aliado un d6 para sumar a una tirada"],
  brujo: ["Magia de pacto: pocos espacios de conjuro, pero vuelven con el descanso corto"],
  clerigo: ["Lanzamiento de conjuros: preparás conjuros de clérigo cada día, con Sabiduría"],
  druida: [
    "Druídico: el idioma secreto de los druidas",
    "Lanzamiento de conjuros: preparás conjuros de druida cada día, con Sabiduría",
  ],
  explorador: [],
  guerrero: ["Segundo aliento: una vez por descanso te curás 1d10 + tu nivel de guerrero"],
  hechicero: ["Lanzamiento de conjuros: conocés conjuros de hechicero, con Carisma"],
  mago: [
    "Lanzamiento de conjuros: tenés un libro de conjuros de mago, con Inteligencia",
    "Recuperación arcana: una vez por día, en un descanso corto, recuperás algunos espacios",
  ],
  monje: [
    "Defensa sin armadura: sin armadura ni escudo, tu CA es 10 + Destreza + Sabiduría",
    "Artes marciales: pegás desarmado con un d4 y Destreza, y un golpe más como acción adicional",
  ],
  paladin: [
    "Sentido divino: sentís celestiales, infernales y muertos vivientes cerca",
    "Imposición de manos: una reserva de 5 PV por nivel de paladín para curar",
  ],
  picaro: [
    "Ataque furtivo: +1d6 una vez por turno, con ventaja o con un aliado al lado del enemigo",
    "Jerga de ladrones: el idioma secreto de los pícaros",
  ],
};

/** La subclase del SRD de cada clase, en qué nivel se elige y qué da después. */
export const SUBCLASES: Record<Clase, Subclase & { nivel: number }> = {
  barbaro: {
    nombre: "Senda del Berserker",
    claves: ["berserker"],
    nivel: 3,
    rasgos: {
      3: ["Frenesí: en furia, un ataque más por turno como acción adicional (y cansancio al terminar)"],
      6: ["Furia irracional: en furia no te pueden encantar ni asustar"],
      10: ["Presencia intimidante: con tu acción, asustás a alguien"],
      14: ["Represalia: si te dañan de cerca, devolvés un ataque con tu reacción"],
    },
  },
  bardo: {
    nombre: "Colegio del Conocimiento",
    claves: ["conocimiento", "saber", "lore"],
    nivel: 3,
    rasgos: {
      3: [
        "Competencias adicionales: tres habilidades más",
        "Palabras cortantes: gastás inspiración para restar a la tirada de un enemigo",
      ],
      6: ["Secretos mágicos adicionales: dos conjuros de cualquier clase"],
      14: ["Habilidad sin par: gastás inspiración para sumarla a tus propias pruebas"],
    },
    elecciones: { 3: [["competencias_saber", 3]], 6: [["secretos_saber", 2]] },
  },
  brujo: {
    nombre: "El Infernal",
    claves: ["infernal", "fiend", "diablo"],
    nivel: 1,
    rasgos: {
      1: ["Bendición del oscuro: al tumbar a un enemigo ganás PV temporales"],
      6: ["Suerte del oscuro: una vez por descanso, sumás 1d10 a una prueba o salvación"],
      10: ["Resistencia infernal: elegís un tipo de daño al que resistís"],
      14: ["Lanzar al infierno: mandás a un enemigo al infierno un turno, con 10d10 de daño psíquico"],
    },
  },
  clerigo: {
    nombre: "Dominio de la Vida",
    claves: ["vida", "life"],
    nivel: 1,
    rasgos: {
      1: [
        "Competencia adicional: armadura pesada",
        "Discípulo de la vida: tus curaciones suman 2 + el nivel del conjuro",
      ],
      2: ["Canalizar divinidad, Preservar la vida: repartís 5 PV por nivel entre los heridos"],
      6: ["Sanador bendito: al curar a otro, vos también te curás"],
      8: ["Golpe divino: una vez por turno, +1d8 radiante al pegar con un arma"],
      14: ["Golpe divino: +2d8"],
      17: ["Curación suprema: tus curaciones dan el máximo de cada dado"],
    },
  },
  druida: {
    nombre: "Círculo de la Tierra",
    claves: ["tierra", "land"],
    nivel: 2,
    rasgos: {
      2: [
        "Truco adicional: uno más de druida",
        "Recuperación natural: en un descanso corto recuperás algunos espacios de conjuro",
      ],
      3: ["Conjuros de círculo: según tu tierra, tenés conjuros siempre preparados"],
      6: ["Zancada por la tierra: el terreno difícil no mágico no te frena"],
      10: [
        "Custodia de la naturaleza: inmune a venenos y enfermedades, y a encantos de elementales y feéricos",
      ],
      14: ["Santuario de la naturaleza: las bestias y plantas dudan antes de atacarte"],
    },
    elecciones: { 2: [["truco_tierra", 1]], 3: [["tierra", 1]] },
  },
  explorador: {
    nombre: "Cazador",
    claves: ["cazador", "hunter"],
    nivel: 3,
    rasgos: {
      3: ["Presa del cazador: una técnica para cazar"],
      7: ["Tácticas defensivas: una defensa"],
      11: ["Ataque múltiple: atacás a varios de una vez"],
      15: ["Defensa superior del cazador: una defensa más"],
    },
    elecciones: {
      3: [["presa", 1]],
      7: [["tacticas", 1]],
      11: [["multiple", 1]],
      15: [["superior", 1]],
    },
  },
  guerrero: {
    nombre: "Campeón",
    claves: ["campeon", "champion"],
    nivel: 3,
    rasgos: {
      3: ["Crítico mejorado: hacés crítico con 19 o 20"],
      7: ["Atleta extraordinario: sumás media competencia a Fuerza, Destreza y Constitución y saltás más"],
      10: ["Estilo de combate adicional: uno más"],
      15: ["Crítico superior: hacés crítico con 18, 19 o 20"],
      18: ["Superviviente: si estás herido, recuperás 5 + Constitución PV al empezar tu turno"],
    },
    elecciones: { 10: [["estilo_guerrero", 1]] },
  },
  hechicero: {
    nombre: "Linaje dracónico",
    claves: ["draconic", "dragon"],
    nivel: 1,
    rasgos: {
      1: [
        "Ancestro dracónico: hablás dracónico y tenés un tipo de dragón",
        "Resistencia dracónica: +1 PV por nivel y CA 13 + Destreza sin armadura",
      ],
      6: ["Afinidad elemental: sumás tu Carisma al daño del elemento de tu dragón"],
      14: ["Alas de dragón: te salen alas y volás"],
      18: ["Presencia dracónica: con 5 puntos de hechicería, asustás o encantás a los que están cerca"],
    },
    elecciones: { 1: [["ancestro", 1]] },
  },
  mago: {
    nombre: "Escuela de Evocación",
    claves: ["evocacion", "evocation"],
    nivel: 2,
    rasgos: {
      2: [
        "Sabio de la evocación: copiar conjuros de evocación te cuesta la mitad",
        "Esculpir conjuros: tus evocaciones no dañan a los aliados que elijas",
      ],
      6: ["Truco potente: los que pasan la salvación de tus trucos igual reciben la mitad del daño"],
      10: ["Evocación potenciada: sumás tu Inteligencia al daño de tus evocaciones"],
      14: ["Sobrecanalizar: un conjuro hace el daño máximo (y te puede lastimar si repetís)"],
    },
  },
  monje: {
    nombre: "Camino de la Mano Abierta",
    claves: ["mano abierta", "open hand"],
    nivel: 3,
    rasgos: {
      3: ["Técnica de la mano abierta: tu Ráfaga de golpes tira, empuja o deja sin reacción"],
      6: ["Integridad corporal: una vez por descanso largo te curás tres veces tu nivel"],
      11: ["Tranquilidad: después de un descanso largo, estás bajo santuario"],
      17: ["Palma temblorosa: vibraciones que pueden dejar a alguien en 0 PV"],
    },
  },
  paladin: {
    nombre: "Juramento de Devoción",
    claves: ["devocion", "devotion"],
    nivel: 3,
    rasgos: {
      3: [
        "Conjuros de juramento: algunos siempre preparados",
        "Canalizar divinidad: Arma sagrada (+Carisma al ataque) o Expulsar a los impíos",
      ],
      7: ["Aura de devoción: vos y los aliados a 10 pies no pueden ser encantados"],
      15: ["Pureza de espíritu: siempre bajo protección contra el bien y el mal"],
      20: ["Nimbo sagrado: un aura de luz que daña a los enemigos cercanos"],
    },
  },
  picaro: {
    nombre: "Ladrón",
    claves: ["ladron", "thief"],
    nivel: 3,
    rasgos: {
      3: [
        "Manos rápidas: acción astuta para usar objetos o forzar cerraduras",
        "Trabajo en segundo piso: trepás rápido y saltás más lejos",
      ],
      9: ["Sigilo supremo: ventaja en Sigilo si te movés a la mitad de velocidad"],
      13: ["Usar objeto mágico: usás cualquier objeto mágico, sin importar clase ni raza"],
      17: ["Reflejos de ladrón: dos turnos en la primera ronda de cada combate"],
    },
  },
};

const normal = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Si la subclase que tiene es la del SRD (aunque venga en inglés o con otro nombre parecido). */
export const esSubclaseSrd = (clase: Clase, subclase: string | null) =>
  !!subclase &&
  [SUBCLASES[clase].nombre, ...SUBCLASES[clase].claves].some((k) => normal(subclase).includes(normal(k)));

/** La única dote del SRD; las demás están en manual.ts. */
export const DOTE_SRD = {
  nombre: "Apresador",
  requisito: { atributo: "fue" as Atributo, minimo: 13 },
  texto: "Apresador: ventaja para atacar a quien tenés agarrado, y lo podés inmovilizar",
};

// Conjuros que se aprenden (no se preparan): conocidos totales por nivel, del 1 al 20.
const CONOCIDOS: Partial<Record<Clase, number[]>> = {
  bardo: [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22],
  hechicero: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15],
  brujo: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
  explorador: [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11],
};
/** Aprende sus conjuros de a uno (no los prepara): al subir de nivel puede cambiar uno por otro. */
export const aprendeConjuros = (clase: Clase) => clase in CONOCIDOS;
const CON_TRUCOS: Clase[] = ["bardo", "brujo", "clerigo", "druida", "hechicero", "mago"];
const COMPLETOS: Clase[] = ["bardo", "clerigo", "druida", "hechicero", "mago"];
/** Los que preparan sus conjuros cada día: el atributo y si suman el nivel entero o la mitad. */
const PREPARAN: Partial<Record<Clase, { atributo: Atributo; mitad: boolean }>> = {
  clerigo: { atributo: "sab", mitad: false },
  druida: { atributo: "sab", mitad: false },
  mago: { atributo: "intel", mitad: false },
  paladin: { atributo: "car", mitad: true },
};

/** Con qué atributo lanza cada clase (guerrero y pícaro, por sus subclases arcanas). */
export const ATRIBUTO_DE_CONJUROS: Record<Clase, Atributo> = {
  barbaro: "sab",
  bardo: "car",
  brujo: "car",
  clerigo: "sab",
  druida: "sab",
  explorador: "sab",
  guerrero: "intel",
  hechicero: "car",
  mago: "intel",
  monje: "sab",
  paladin: "car",
  picaro: "intel",
};

/** El nivel de conjuro más alto que puede aprender la clase en ese nivel (0 si todavía no lanza). */
export function nivelMaximoDeConjuro(clase: Clase, nivel: number, arcana = false): number {
  // Caballero y bribón arcanos: un tercio de lanzador, desde el 3.
  if (arcana) return nivel >= 19 ? 4 : nivel >= 13 ? 3 : nivel >= 7 ? 2 : nivel >= 3 ? 1 : 0;
  if (COMPLETOS.includes(clase)) return Math.min(9, Math.ceil(nivel / 2));
  if (clase === "brujo") return Math.min(5, Math.ceil(nivel / 2)); // del 6 al 9, con el Arcano místico
  if (clase === "paladin" || clase === "explorador") return nivel < 2 ? 0 : Math.min(5, Math.ceil(nivel / 4));
  return 0;
}

/** Cuántos conjuros puede tener preparados la clase en ese nivel; null si no los prepara cada día. */
export function conjurosPreparados(
  clase: Clase,
  nivel: number,
  mod: Record<Atributo, number>,
): number | null {
  const prepara = PREPARAN[clase];
  if (!prepara || nivelMaximoDeConjuro(clase, nivel) === 0) return null;
  return Math.max(1, mod[prepara.atributo] + (prepara.mitad ? Math.floor(nivel / 2) : nivel));
}

/** Arcano místico del brujo: el nivel del conjuro que suma en el 11, 13, 15 y 17. */
const ARCANO: Record<number, number> = { 11: 6, 13: 7, 15: 8, 17: 9 };

/**
 * Cuántos trucos y conjuros nuevos aprende al llegar a `nivel`. El clérigo, el druida y el paladín no aprenden:
 * eligen cada día de toda su lista, hasta `preparados`. El mago aprende dos y elige cada día de su libro.
 */
export function magiaDelNivel(clase: Clase, nivel: number, mod: Record<Atributo, number>) {
  const trucos = CON_TRUCOS.includes(clase) && (nivel === 4 || nivel === 10) ? 1 : 0;
  const nivelMaximo = nivelMaximoDeConjuro(clase, nivel);
  const conocidos = CONOCIDOS[clase];
  const conjuros = conocidos ? conocidos[nivel - 1]! - conocidos[nivel - 2]! : clase === "mago" ? 2 : 0;
  // Secretos mágicos del bardo: los conjuros de estos niveles pueden ser de cualquier clase.
  const deCualquierClase = clase === "bardo" && [10, 14, 18].includes(nivel);
  const arcano = clase === "brujo" ? (ARCANO[nivel] ?? null) : null;
  return {
    trucos,
    conjuros,
    nivelMaximo,
    deCualquierClase,
    arcano,
    preparados: conjurosPreparados(clase, nivel, mod),
  };
}
