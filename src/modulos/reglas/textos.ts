import type { Clase } from "./clases";
import type { Atributo, Habilidad } from "./ficha";

/** Nombres y explicaciones para quien no conoce las reglas. */
export const NOMBRE_ATRIBUTO: Record<Atributo, string> = {
  fue: "Fuerza",
  des: "Destreza",
  con: "Constitución",
  intel: "Inteligencia",
  sab: "Sabiduría",
  car: "Carisma",
};

export const NOMBRE_CLASE: Record<Clase, string> = {
  barbaro: "bárbaro",
  bardo: "bardo",
  brujo: "brujo",
  clerigo: "clérigo",
  druida: "druida",
  explorador: "explorador",
  guerrero: "guerrero",
  hechicero: "hechicero",
  mago: "mago",
  monje: "monje",
  paladin: "paladín",
  picaro: "pícaro",
};

export const NOMBRE_HABILIDAD: Record<Habilidad, string> = {
  acrobacias: "Acrobacias",
  trato_animales: "Trato con animales",
  arcanos: "Arcanos",
  atletismo: "Atletismo",
  engano: "Engaño",
  historia: "Historia",
  perspicacia: "Perspicacia",
  intimidacion: "Intimidación",
  investigacion: "Investigación",
  medicina: "Medicina",
  naturaleza: "Naturaleza",
  percepcion: "Percepción",
  interpretacion: "Interpretación",
  persuasion: "Persuasión",
  religion: "Religión",
  juego_de_manos: "Juego de manos",
  sigilo: "Sigilo",
  supervivencia: "Supervivencia",
};

export const PARA_QUE_SIRVE: Record<Habilidad, string> = {
  acrobacias: "mantener el equilibrio, hacer piruetas o zafar de un agarre",
  trato_animales: "calmar, montar o entender a un animal",
  arcanos: "saber de magia, conjuros, objetos mágicos y otros planos",
  atletismo: "trepar, saltar, nadar o empujar con fuerza",
  engano: "mentir de forma convincente o disfrazar tus intenciones",
  historia: "recordar hechos del pasado, reinos, guerras y leyendas",
  perspicacia: "darte cuenta de si alguien miente o qué quiere de verdad",
  intimidacion: "asustar o presionar a alguien para que haga lo que querés",
  investigacion: "buscar pistas, deducir cómo funciona algo o encontrar lo escondido",
  medicina: "estabilizar a un herido o saber de qué está enfermo alguien",
  naturaleza: "saber de plantas, animales, el clima y el terreno",
  percepcion: "ver, oír u oler algo: una emboscada, un ruido, una puerta oculta",
  interpretacion: "actuar, cantar, tocar música o contar una historia ante otros",
  persuasion: "convencer a alguien con buenos argumentos o con encanto",
  religion: "saber de dioses, ritos, cultos y criaturas sagradas o profanas",
  juego_de_manos: "robar un bolsillo, esconder un objeto o hacer un truco con las manos",
  sigilo: "moverte sin que te vean ni te oigan",
  supervivencia: "seguir rastros, orientarte, cazar o encontrar refugio",
};
