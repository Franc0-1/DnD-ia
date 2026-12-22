import type { Clase } from "./clases";
import { clasesDe, type ConClases } from "./multiclase";
import { esSubclaseSrd, SUBCLASES } from "./progresion";

// Las subclases del Manual del Jugador que no son del SRD (sus rasgos con palabras propias), los conjuros que cada
// una tiene siempre listos y los que suma a la lista del brujo. Los nombres son los del catálogo de conjuros.

type PorNivel<T> = Record<number, T[]>;
/** Qué se elige: el id de `CATALOGO_ELECCIONES` y cuántos. */
export type Eleccion = [id: string, cuantos: number];

export interface Subclase {
  nombre: string;
  /** Cómo puede venir escrita en una hoja importada. */
  claves: string[];
  rasgos: PorNivel<string>;
  elecciones?: PorNivel<Eleccion>;
}

const ERUDITO = (escuela: string) =>
  `Erudito: copiar conjuros de ${escuela} en tu libro cuesta la mitad de oro y de tiempo`;
const GOLPE_DIVINO = (tipo: string) => ({
  8: [`Golpe divino: una vez por turno, +1d8 de daño ${tipo} al pegar con un arma`],
  14: [`Golpe divino: ahora +2d8 de daño ${tipo}`],
});
const POTENTE = "Conjuros potentes: sumás tu Sabiduría al daño de tus trucos de clérigo";
const MAGIA_ARCANA = (escuelas: string) =>
  `Lanzamiento de conjuros: aprendés conjuros de mago con Inteligencia, casi todos de ${escuelas}`;

export const OTRAS: Record<Clase, Subclase[]> = {
  barbaro: [
    {
      nombre: "Senda del Guerrero Totémico",
      claves: ["totem"],
      rasgos: {
        3: [
          "Buscador espiritual: lanzás Sentido animal y Hablar con los animales como rituales",
          "Espíritu tótem: un animal te protege mientras estás en furia",
        ],
        6: ["Aspecto de la bestia: un don de tu animal, siempre activo"],
        10: ["Caminante espiritual: lanzás Comunión con la naturaleza como ritual"],
        14: ["Sintonía totémica: un poder mayor de tu animal en furia"],
      },
      elecciones: { 3: [["totem", 1]], 6: [["aspecto", 1]], 14: [["sintonia", 1]] },
    },
  ],
  bardo: [
    {
      nombre: "Colegio del Valor",
      claves: ["valor", "valentia"],
      rasgos: {
        3: [
          "Competencias adicionales: armadura media, escudos y armas marciales",
          "Inspiración de combate: tu dado de inspiración también suma al daño, o a la CA contra un ataque",
        ],
        6: ["Ataque extra: atacás dos veces con la acción Atacar"],
        14: ["Magia de batalla: si lanzás un conjuro con tu acción, atacás con la adicional"],
      },
    },
  ],
  brujo: [
    {
      nombre: "La Archihada",
      claves: ["archihada", "archfey"],
      rasgos: {
        1: [
          "Presencia feérica: una vez por descanso, los que están a 10 pies salvan Sabiduría o quedan hechizados o asustados",
        ],
        6: [
          "Escape brumoso: una vez por descanso, si te dañan, te volvés invisible y te teletransportás 60 pies",
        ],
        10: ["Defensas seductoras: no te pueden hechizar, y devolvés el intento"],
        14: ["Delirio oscuro: una vez por descanso, hundís a alguien en una ilusión que lo hechiza o asusta"],
      },
    },
    {
      nombre: "El Gran Antiguo",
      claves: ["gran antiguo", "primigenio", "great old one"],
      rasgos: {
        1: ["Mente despierta: hablás con la mente con quien veas a 30 pies"],
        6: [
          "Guardia entrópica: una vez por descanso, das desventaja a un ataque contra vos; si falla, tu próximo ataque contra ese tiene ventaja",
        ],
        10: [
          "Escudo de pensamientos: nadie te lee la mente y resistís el daño psíquico, que además devolvés",
        ],
        14: ["Crear esclavo: tocás a un humanoide incapacitado y queda hechizado por vos"],
      },
    },
  ],
  clerigo: [
    {
      nombre: "Dominio del Conocimiento",
      claves: ["conocimiento", "knowledge"],
      rasgos: {
        1: ["Bendiciones del conocimiento: dos idiomas y dos habilidades de saber, con competencia doble"],
        2: [
          "Canalizar divinidad, Conocimiento de las edades: 10 minutos de competencia en una habilidad o herramienta",
        ],
        6: [
          "Canalizar divinidad, Leer pensamientos: si falla Sabiduría, le leés la mente un minuto y podés sugerirle algo",
        ],
        8: [POTENTE],
        17: ["Visiones del pasado: meditando, ves lo que pasó con un objeto o en un lugar"],
      },
      elecciones: {
        1: [
          ["bendicion_conocimiento", 2],
          ["idioma_conocimiento", 2],
        ],
      },
    },
    {
      nombre: "Dominio de la Guerra",
      claves: ["guerra", "war"],
      rasgos: {
        1: [
          "Competencias adicionales: armas marciales y armadura pesada",
          "Clérigo de guerra: al atacar, un ataque más con la adicional; tantas veces por descanso largo como tu Sabiduría",
        ],
        2: ["Canalizar divinidad, Impacto guiado: +10 a una tirada de ataque"],
        6: [
          "Canalizar divinidad, Bendición del dios de la guerra: con tu reacción, +10 al ataque de un aliado",
        ],
        ...GOLPE_DIVINO("del tipo de tu arma"),
        17: ["Avatar de batalla: resistís el daño físico de armas no mágicas"],
      },
    },
    {
      nombre: "Dominio de la Luz",
      claves: ["luz", "light"],
      rasgos: {
        1: [
          "Fulgor protector: con tu reacción, das desventaja a quien te ataca a 30 pies; tantas veces por descanso largo como tu Sabiduría",
        ],
        2: [
          "Canalizar divinidad, Resplandor del alba: 2d10 + tu nivel de daño radiante a los enemigos a 30 pies",
        ],
        6: ["Fulgor mejorado: el Fulgor protector también cuida a otros"],
        8: [POTENTE],
        17: ["Corona de luz: un aura en la que tus enemigos salvan peor contra el fuego y lo radiante"],
      },
    },
    {
      nombre: "Dominio de la Naturaleza",
      claves: ["naturaleza", "nature"],
      rasgos: {
        1: [
          "Acólito de la naturaleza: un truco de druida y una habilidad más",
          "Competencia adicional: armadura pesada",
        ],
        2: ["Canalizar divinidad, Hechizar animales y plantas: a 30 pies, si fallan Sabiduría"],
        6: [
          "Amortiguar elementos: con tu reacción, vos o alguien a 30 pies resiste ácido, frío, fuego, relámpago o trueno",
        ],
        ...GOLPE_DIVINO("de frío, fuego o relámpago"),
        17: ["Maestro de la naturaleza: les das órdenes a los animales y plantas que hechizaste"],
      },
      elecciones: {
        1: [
          ["acolito_habilidad", 1],
          ["acolito_truco", 1],
        ],
      },
    },
    {
      nombre: "Dominio de la Superchería",
      claves: ["supercher", "engano", "trickery"],
      rasgos: {
        1: ["Bendición del tramposo: tocás a otro y tiene ventaja en Sigilo por una hora"],
        2: [
          "Canalizar divinidad, Invocar duplicidad: una copia ilusoria por un minuto; al lado de ella atacás con ventaja",
        ],
        6: ["Canalizar divinidad, Capa de sombras: invisible hasta el final de tu próximo turno"],
        ...GOLPE_DIVINO("de veneno"),
        17: ["Duplicidad mejorada: hasta cuatro copias"],
      },
    },
    {
      nombre: "Dominio de la Tempestad",
      claves: ["tempestad", "tempest"],
      rasgos: {
        1: [
          "Competencias adicionales: armas marciales y armadura pesada",
          "Ira de la tormenta: con tu reacción, 2d8 de trueno o relámpago a quien te pegó de cerca; tantas veces por descanso largo como tu Sabiduría",
        ],
        2: ["Canalizar divinidad, Ira destructiva: tu trueno o relámpago hace el daño máximo"],
        6: ["Golpe de rayo: tu daño de relámpago empuja 10 pies"],
        ...GOLPE_DIVINO("de trueno"),
        17: ["Hijo de la tormenta: al aire libre volás a tu velocidad"],
      },
    },
  ],
  druida: [
    {
      nombre: "Círculo de la Luna",
      claves: ["luna", "moon"],
      rasgos: {
        2: [
          "Forma salvaje de combate: te transformás con la acción adicional, y transformado gastás espacios para curarte 1d8 por nivel",
          "Formas del círculo: bestias de VD 1, y desde el 6 de un tercio de tu nivel",
        ],
        6: ["Golpe primitivo: tus golpes de bestia cuentan como mágicos"],
        10: ["Forma salvaje elemental: con dos usos, te convertís en un elemental"],
        14: ["Mil formas: lanzás Alterar el propio aspecto cuando quieras"],
      },
    },
  ],
  explorador: [
    {
      nombre: "Señor de las Bestias",
      claves: ["bestias", "beast master"],
      rasgos: {
        3: [
          "Compañero animal: una bestia de VD 1/4 que pelea con vos; suma tu competencia y tiene cuatro PV por nivel",
        ],
        7: ["Entrenamiento excepcional: con la adicional le ordenás correr, retirarse, esquivar o ayudar"],
        11: ["Furia bestial: tu compañero ataca dos veces"],
        15: ["Compartir conjuros: lo que te lanzás a vos también le sirve a él a 30 pies"],
      },
    },
  ],
  guerrero: [
    {
      nombre: "Caballero arcano",
      claves: ["caballero arcano", "caballero mistico", "eldritch"],
      rasgos: {
        3: [
          MAGIA_ARCANA("abjuración y evocación"),
          "Vínculo con el arma: tu arma vuelve a tu mano con la adicional y no te pueden desarmar",
        ],
        7: ["Magia de guerra: si lanzás un truco con tu acción, atacás con la adicional"],
        10: ["Golpe arcano: a quien le pegás, salva con desventaja contra tu próximo conjuro"],
        15: ["Carga arcana: con Oleada de acción te teletransportás 30 pies"],
        18: ["Magia de guerra mejorada: también después de un conjuro con espacio"],
      },
      elecciones: {
        3: [["trucos_arcano", 2]],
        10: [["trucos_arcano", 1]],
      },
    },
    {
      nombre: "Maestro de batalla",
      claves: ["maestro de batalla", "battle master"],
      rasgos: {
        3: [
          "Superioridad en combate: cuatro dados d8 por descanso para tus maniobras",
          "Estudiante de guerra: competencia con unas herramientas de artesano",
        ],
        7: [
          "Superioridad en combate: cinco dados",
          "Conocé a tu enemigo: mirándolo un minuto sabés si te gana en algo",
        ],
        10: ["Superioridad en combate: tus dados son d10"],
        15: [
          "Superioridad en combate: seis dados",
          "Implacable: si tirás iniciativa sin dados, recuperás uno",
        ],
        18: ["Superioridad en combate: tus dados son d12"],
      },
      elecciones: {
        3: [
          ["maniobra", 3],
          ["herramienta_guerra", 1],
        ],
        7: [["maniobra", 2]],
        10: [["maniobra", 2]],
        15: [["maniobra", 2]],
      },
    },
  ],
  hechicero: [
    {
      nombre: "Magia salvaje",
      claves: ["salvaje", "wild"],
      rasgos: {
        1: [
          "Oleada de magia salvaje: después de un conjuro con espacio, un 1 en el d20 desata algo al azar",
          "Mareas de caos: una vez por descanso largo, ventaja en una tirada",
        ],
        6: ["Curvar la suerte: con tu reacción y 2 puntos, 1d4 a favor o en contra de la tirada de otro"],
        14: ["Caos controlado: tirás dos veces la oleada y elegís"],
        18: ["Bombardeo de conjuros: un dado de daño que sale máximo se tira otra vez, una vez por turno"],
      },
    },
  ],
  mago: [
    {
      nombre: "Escuela de Abjuración",
      claves: ["abjura"],
      rasgos: {
        2: [
          ERUDITO("abjuración"),
          "Guardián arcano: tus abjuraciones crean una barrera de PV (el doble de tu nivel + Inteligencia) que recibe el daño",
        ],
        6: ["Guardián proyectado: con tu reacción, el guardián protege a otro a 30 pies"],
        10: ["Abjuración mejorada: sumás tu competencia a las pruebas de Contrahechizo y Disipar magia"],
        14: ["Resistencia a conjuros: ventaja en las salvaciones contra conjuros y la mitad de su daño"],
      },
    },
    {
      nombre: "Escuela de Adivinación",
      claves: ["adivinacion", "divination"],
      rasgos: {
        2: [
          ERUDITO("adivinación"),
          "Portento: después del descanso largo tirás dos d20 y los guardás para cambiar tiradas",
        ],
        6: ["Adivinación experta: al lanzar una adivinación de nivel 2 o más recuperás un espacio menor"],
        10: ["El tercer ojo: con tu acción, ves en la oscuridad, lo etéreo, lo invisible o leés todo"],
        14: ["Portento mayor: tres d20"],
      },
    },
    {
      nombre: "Escuela de Conjuración",
      claves: ["conjuracion", "conjuration"],
      rasgos: {
        2: [ERUDITO("conjuración"), "Conjuración menor: creás un objeto chico por una hora"],
        6: ["Transposición benigna: te teletransportás 30 pies o cambiás de lugar con un aliado"],
        10: ["Conjuración concentrada: el daño no te corta la concentración en una conjuración"],
        14: ["Invocaciones duraderas: lo que conjurás tiene 30 PV temporales"],
      },
    },
    {
      nombre: "Escuela de Encantamiento",
      claves: ["encantamiento", "enchantment"],
      rasgos: {
        2: [
          ERUDITO("encantamiento"),
          "Mirada hipnótica: alguien a 5 pies que falla Sabiduría queda quieto e incapacitado mientras lo mirás",
        ],
        6: ["Encanto instintivo: con tu reacción, desviás a otro el ataque de quien falla Sabiduría"],
        10: ["Encantamiento dividido: un encantamiento de un objetivo alcanza a otro más"],
        14: ["Alterar recuerdos: el hechizado no sabe que lo estuvo, y le podés borrar unas horas"],
      },
    },
    {
      nombre: "Escuela de Ilusión",
      claves: ["ilusion", "illusion"],
      rasgos: {
        2: [ERUDITO("ilusión"), "Ilusión menor mejorada: la sabés, con sonido e imagen a la vez"],
        6: ["Ilusiones maleables: con tu acción cambiás una ilusión que dura"],
        10: ["Ser ilusorio: una vez por descanso, un ataque contra vos falla solo"],
        14: ["Realidad ilusoria: volvés real por un minuto un objeto de tu ilusión"],
      },
      elecciones: { 2: [["truco_ilusion", 1]] },
    },
    {
      nombre: "Escuela de Nigromancia",
      claves: ["nigromancia", "necromancy"],
      rasgos: {
        2: [
          ERUDITO("nigromancia"),
          "Cosecha sombría: si matás con un conjuro, te curás el doble de su nivel (el triple si es de nigromancia)",
        ],
        6: ["Esclavos muertos vivientes: Reanimar a los muertos levanta uno más, y todos son más fuertes"],
        10: ["Acostumbrado a los muertos: resistís el daño necrótico"],
        14: ["Comandar muertos vivientes: si falla Carisma, uno te obedece"],
      },
    },
    {
      nombre: "Escuela de Transmutación",
      claves: ["transmutacion", "transmutation"],
      rasgos: {
        2: [ERUDITO("transmutación"), "Alquimia menor: cambiás por una hora el material de un objeto"],
        6: ["Piedra del transmutador: quien la lleva gana el beneficio que elijas"],
        10: ["Cambiaformas: una vez por descanso, Polimorfar sobre vos sin gastar espacio (bestia de VD 1)"],
        14: ["Maestro transmutador: gastás la piedra en un milagro mayor"],
      },
      elecciones: { 6: [["piedra", 1]] },
    },
  ],
  monje: [
    {
      nombre: "Camino de la Sombra",
      claves: ["sombra", "shadow"],
      rasgos: {
        3: [
          "Artes sombrías: con 2 de ki lanzás Oscuridad, Visión en la oscuridad, Pasar sin dejar rastro o Silencio",
        ],
        6: [
          "Paso sombrío: con la adicional, saltás 60 pies de una sombra a otra y tu próximo ataque tiene ventaja",
        ],
        11: ["Capa de sombras: en la penumbra, con tu acción, te volvés invisible"],
        17: ["Oportunista: con tu reacción, atacás a quien otro acaba de golpear al lado tuyo"],
      },
    },
    {
      nombre: "Camino de los Cuatro Elementos",
      claves: ["elementos", "four elements"],
      rasgos: {
        3: ["Discípulo de los elementos: disciplinas que gastan ki, además de Sintonía elemental"],
      },
      elecciones: {
        3: [["disciplina", 1]],
        6: [["disciplina", 1]],
        11: [["disciplina", 1]],
        17: [["disciplina", 1]],
      },
    },
  ],
  paladin: [
    {
      nombre: "Juramento de los Ancestros",
      claves: ["ancestros", "antiguos", "ancients"],
      rasgos: {
        3: [
          "Conjuros de juramento: algunos siempre preparados",
          "Canalizar divinidad: Ira de la naturaleza (enredaderas que apresan) o Expulsar a los infieles",
        ],
        7: ["Aura de custodia: vos y los aliados a 10 pies reciben la mitad del daño de los conjuros"],
        15: ["Centinela imperecedero: una vez por descanso largo, si caés a 0 PV quedás en 1"],
        20: ["Campeón ancestral: un minuto con 10 PV por turno y conjuros más rápidos"],
      },
    },
    {
      nombre: "Juramento de Venganza",
      claves: ["venganza", "vengeance"],
      rasgos: {
        3: [
          "Conjuros de juramento: algunos siempre preparados",
          "Canalizar divinidad: Voto de enemistad (ventaja contra uno) o Renunciar al enemigo (lo asusta y lo frena)",
        ],
        7: ["Vengador implacable: tras un ataque de oportunidad que pega, te movés la mitad de tu velocidad"],
        15: ["Alma de venganza: con tu reacción, atacás a quien tiene tu Voto de enemistad si ataca"],
        20: ["Ángel vengador: una hora con alas y un aura que asusta"],
      },
    },
  ],
  picaro: [
    {
      nombre: "Asesino",
      claves: ["asesino", "assassin"],
      rasgos: {
        3: [
          "Competencias adicionales: kit de disfraz y kit de envenenador",
          "Asesinar: ventaja contra quien todavía no jugó su turno, y crítico contra los sorprendidos",
        ],
        9: ["Experto en infiltración: en una semana y con 25 po te armás una identidad falsa"],
        13: ["Impostor: imitás la voz, la letra y los modos de otro"],
        17: ["Golpe mortal: un sorprendido que falla Constitución recibe el doble de daño"],
      },
    },
    {
      nombre: "Bribón arcano",
      claves: ["bribon arcano", "embaucador arcano", "arcane trickster"],
      rasgos: {
        3: [
          MAGIA_ARCANA("encantamiento e ilusión"),
          "Mano de mago prestidigitadora: es invisible y hace Juego de manos a distancia",
        ],
        9: ["Emboscada mágica: si estás escondido, salvan con desventaja contra tu conjuro"],
        13: ["Bribón versátil: tu mano de mago distrae a uno y lo atacás con ventaja"],
        17: [
          "Ladrón de conjuros: una vez por descanso largo, con tu reacción, le robás el conjuro a quien te lo lanzó",
        ],
      },
      elecciones: {
        3: [["trucos_arcano", 2]],
        10: [["trucos_arcano", 1]],
      },
    },
  ],
};

const normal = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Todas las de una clase, la del SRD (la recomendada) adelante. */
export const subclasesDe = (clase: Clase): Subclase[] => [SUBCLASES[clase], ...OTRAS[clase]];

/** La subclase del manual que corresponde a la que tiene anotada; null si no es ninguna. */
export function subclaseDe(clase: Clase, subclase: string | null | undefined): Subclase | null {
  if (!subclase) return null;
  const n = normal(subclase);
  const otra = OTRAS[clase].find((x) => [x.nombre, ...x.claves].some((k) => n.includes(normal(k))));
  return otra ?? (esSubclaseSrd(clase, subclase) ? SUBCLASES[clase] : null);
}

/** Si tiene esa subclase (por su nombre en la tabla) con al menos ese nivel de su clase. */
export const tieneSubclase = (p: ConClases, clase: Clase, nombre: string, nivel = 1) =>
  clasesDe(p).some(
    (c) => c.id === clase && c.nivel >= nivel && subclaseDe(clase, c.subclase)?.nombre === nombre,
  );

export const rasgosHasta = (s: Subclase, nivel: number) =>
  Object.entries(s.rasgos)
    .filter(([n]) => Number(n) <= nivel)
    .flatMap(([, r]) => r);

/** Los rasgos que le dan sus subclases a su nivel. */
export const rasgosDeSubclases = (p: ConClases) =>
  clasesDe(p).flatMap((c) => {
    const s = c.id && subclaseDe(c.id, c.subclase);
    return s ? rasgosHasta(s, c.nivel) : [];
  });

// ——— Conjuros que da la subclase ———

/** Siempre preparados, desde ese nivel de la clase: no se eligen ni cuentan para el límite. Con "*", un truco. */
const SIEMPRE: Record<string, PorNivel<string>> = {
  "Dominio de la Vida": {
    1: ["Bendecir", "Curar heridas"],
    3: ["Restablecimiento menor", "Arma espiritual"],
    5: ["Faro de esperanza", "Revivir"],
    7: ["Custodia contra la muerte", "Guardián de la fe"],
    9: ["Curar heridas en masa", "Revivir a los muertos"],
  },
  "Dominio del Conocimiento": {
    1: ["Orden imperiosa", "Identificar"],
    3: ["Augurio", "Sugestión"],
    5: ["Indetectabilidad", "Hablar con los muertos"],
    7: ["Ojo arcano", "Confusión"],
    9: ["Conocimiento de leyendas", "Escudriñamiento"],
  },
  "Dominio de la Guerra": {
    1: ["Favor divino", "Escudo de la fe"],
    3: ["Arma mágica", "Arma espiritual"],
    5: ["Manto del cruzado", "Espíritus guardianes"],
    7: ["Libertad de movimiento", "Piel pétrea"],
    9: ["Descarga flamígera", "Inmovilizar monstruo"],
  },
  "Dominio de la Luz": {
    1: ["*Luz", "Manos ardientes", "Fuego feérico"],
    3: ["Esfera flamígera", "Rayo abrasador"],
    5: ["Luz del día", "Bola de fuego"],
    7: ["Guardián de la fe", "Muro de fuego"],
    9: ["Descarga flamígera", "Escudriñamiento"],
  },
  "Dominio de la Naturaleza": {
    1: ["Amistad con los animales", "Hablar con los animales"],
    3: ["Piel robliza", "Brote de espinas"],
    5: ["Crecimiento vegetal", "Muro de viento"],
    7: ["Dominar bestia", "Hiedras atrapadoras"],
    9: ["Plaga de insectos", "Zancada arbórea"],
  },
  "Dominio de la Superchería": {
    1: ["Hechizar persona", "Disfrazarse"],
    3: ["Imagen múltiple", "Pasar sin dejar rastro"],
    5: ["Intermitencia", "Disipar magia"],
    7: ["Puerta dimensional", "Polimorfar"],
    9: ["Dominar persona", "Modificar recuerdo"],
  },
  "Dominio de la Tempestad": {
    1: ["Nube brumosa", "Onda atronadora"],
    3: ["Ráfaga de viento", "Estallar"],
    5: ["Llamar al relámpago", "Tormenta de granizo"],
    7: ["Controlar el agua", "Tormenta de hielo"],
    9: ["Onda destructiva", "Plaga de insectos"],
  },
  "Juramento de Devoción": {
    3: ["Protección contra el bien y el mal", "Santuario"],
    5: ["Restablecimiento menor", "Zona de verdad"],
    9: ["Faro de esperanza", "Disipar magia"],
    13: ["Libertad de movimiento", "Guardián de la fe"],
    17: ["Comunión", "Descarga flamígera"],
  },
  "Juramento de los Ancestros": {
    3: ["Impacto enmarañador", "Hablar con los animales"],
    5: ["Rayo de luna", "Paso brumoso"],
    9: ["Crecimiento vegetal", "Protección contra la energía"],
    13: ["Tormenta de hielo", "Piel pétrea"],
    17: ["Comunión con la naturaleza", "Zancada arbórea"],
  },
  "Juramento de Venganza": {
    3: ["Perdición", "Marca del cazador"],
    5: ["Inmovilizar persona", "Paso brumoso"],
    9: ["Acelerar", "Protección contra la energía"],
    13: ["Destierro", "Puerta dimensional"],
    17: ["Inmovilizar monstruo", "Escudriñamiento"],
  },
  "Escuela de Ilusión": { 2: ["*Ilusión menor"] },
  "Camino de la Sombra": { 3: ["*Ilusión menor"] },
  "Bribón arcano": { 3: ["*Mano de mago"] },
};

/** Los del Círculo de la Tierra, según la tierra que eligió. */
export const CONJUROS_DE_TIERRA: Record<string, PorNivel<string>> = {
  Ártico: {
    3: ["Brote de espinas", "Inmovilizar persona"],
    5: ["Tormenta de granizo", "Ralentizar"],
    7: ["Libertad de movimiento", "Tormenta de hielo"],
    9: ["Comunión con la naturaleza", "Cono de frío"],
  },
  Bosque: {
    3: ["Piel robliza", "Trepar cual arácnido"],
    5: ["Crecimiento vegetal", "Llamar al relámpago"],
    7: ["Adivinación", "Libertad de movimiento"],
    9: ["Comunión con la naturaleza", "Zancada arbórea"],
  },
  Costa: {
    3: ["Imagen múltiple", "Paso brumoso"],
    5: ["Caminar sobre las aguas", "Respiración acuática"],
    7: ["Controlar el agua", "Libertad de movimiento"],
    9: ["Conjurar elemental", "Escudriñamiento"],
  },
  Desierto: {
    3: ["Contorno borroso", "Silencio"],
    5: ["Crear comida y agua", "Protección contra la energía"],
    7: ["Marchitar", "Terreno alucinatorio"],
    9: ["Muro de piedra", "Plaga de insectos"],
  },
  Infraoscuridad: {
    3: ["Telaraña", "Trepar cual arácnido"],
    5: ["Forma gaseosa", "Nube apestosa"],
    7: ["Invisibilidad mayor", "Transformar piedra"],
    9: ["Nube aniquiladora", "Plaga de insectos"],
  },
  Montaña: {
    3: ["Brote de espinas", "Trepar cual arácnido"],
    5: ["Fundirse con la piedra", "Rayo relampagueante"],
    7: ["Transformar piedra", "Piel pétrea"],
    9: ["Muro de piedra", "Pasamiento"],
  },
  Pantano: {
    3: ["Flecha ácida de Melf", "Oscuridad"],
    5: ["Caminar sobre las aguas", "Nube apestosa"],
    7: ["Libertad de movimiento", "Localizar criatura"],
    9: ["Escudriñamiento", "Plaga de insectos"],
  },
  Pradera: {
    3: ["Invisibilidad", "Pasar sin dejar rastro"],
    5: ["Acelerar", "Luz del día"],
    7: ["Adivinación", "Libertad de movimiento"],
    9: ["Mensaje onírico", "Plaga de insectos"],
  },
};

/** Los que su subclase le deja lanzar solo como rituales. */
const RITUALES: Record<string, PorNivel<string>> = {
  "Senda del Guerrero Totémico": {
    3: ["Hablar con los animales", "Sentido animal"],
    10: ["Comunión con la naturaleza"],
  },
};
export const ritualesDeSubclase = (p: ConClases) =>
  clasesDe(p).flatMap((c) =>
    Object.entries(RITUALES[(c.id && subclaseDe(c.id, c.subclase)?.nombre) || ""] ?? {})
      .filter(([n]) => Number(n) <= c.nivel)
      .flatMap(([, x]) => x),
  );

/** Los que el patrón suma a la lista del brujo: los aprende como los demás. */
export const DEL_PATRON: Record<string, string[]> = {
  "El Infernal": [
    ...["Manos ardientes", "Orden imperiosa", "Ceguera/Sordera", "Rayo abrasador", "Bola de fuego"],
    ...["Nube apestosa", "Escudo de fuego", "Muro de fuego", "Descarga flamígera", "Sacralizar"],
  ],
  "La Archihada": [
    ...["Fuego feérico", "Dormir", "Calmar emociones", "Fuerza fantasmal", "Intermitencia"],
    ...["Crecimiento vegetal", "Dominar bestia", "Invisibilidad mayor", "Dominar persona", "Similitud"],
  ],
  "El Gran Antiguo": [
    ...["Susurros disonantes", "Terribles carcajadas de Tasha", "Detectar pensamientos", "Fuerza fantasmal"],
    ...["Clarividencia", "Recado", "Dominar bestia", "Tentáculos negros de Evard", "Dominar persona"],
    "Telequinesia",
  ],
};

/** Los conjuros que su subclase le tiene siempre listos, con la clase por la que los tiene. */
export function conjurosSiempreListos(p: ConClases & { rasgos?: readonly string[] | null }) {
  return clasesDe(p).flatMap(({ id: clase, nivel, subclase }) => {
    const s = clase && subclaseDe(clase, subclase);
    if (!clase || !s) return [];
    // La tierra del círculo se elige: "Tierra del círculo: Bosque".
    const tierra =
      s.nombre === "Círculo de la Tierra" &&
      Object.keys(CONJUROS_DE_TIERRA).find((t) =>
        (p.rasgos ?? []).some((r) => normal(r).startsWith(normal(`Tierra del círculo: ${t}`))),
      );
    return Object.entries((tierra ? CONJUROS_DE_TIERRA[tierra] : SIEMPRE[s.nombre]) ?? {})
      .filter(([n]) => Number(n) <= nivel)
      .flatMap(([, lista]) => lista)
      .map((x) => ({ nombre: x.replace("*", ""), truco: x.startsWith("*"), clase }));
  });
}

/** Todos los que la subclase puede darle a esa clase, de cualquier nivel: para saber si una hoja es válida. */
export function conjurosPorSubclase(clase: Clase): string[] {
  const suyas = subclasesDe(clase).map((s) => s.nombre);
  return [
    ...suyas.flatMap((s) => Object.values(SIEMPRE[s] ?? {}).flat()),
    ...suyas.flatMap((s) => DEL_PATRON[s] ?? []),
    ...(clase === "druida" ? Object.values(CONJUROS_DE_TIERRA).flatMap((t) => Object.values(t).flat()) : []),
  ].map((x) => x.replace("*", ""));
}
