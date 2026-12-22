import type { PesoArmadura } from "./armaduras";
import type { Atributo } from "./ficha";

// Las dotes del Manual del Jugador que no están en el SRD, con lo que hace cada una en palabras propias. Son las
// únicas que se pueden elegir: así nadie escribe un poder inventado al subir de nivel.

/** Lo que pide una dote: un atributo en 13 (o alguno de varios), saber lanzar conjuros o saber usar esa armadura. */
type Requisito = Atributo[] | "conjuros" | { armadura: PesoArmadura };
export const OTRAS_DOTES: Record<string, { pide: Requisito | null; texto: string }> = {
  Acechador: {
    pide: ["des"],
    texto: "te escondés con poca luz, fallar a distancia no te delata y la penumbra no te molesta",
  },
  Actor: { pide: null, texto: "+1 a Carisma; ventaja para hacerte pasar por otro, e imitás voces" },
  "Adepto elemental": {
    pide: "conjuros",
    texto: "un tipo de daño: tus conjuros ignoran la resistencia y los 1 cuentan como 2",
  },
  "Adepto marcial": { pide: null, texto: "dos maniobras y un dado de superioridad (d6) por descanso" },
  Afortunado: { pide: null, texto: "3 puntos de suerte por descanso largo: un d20 más en una tirada" },
  Ágil: { pide: null, texto: "+10 pies; si atacás a alguien de cerca, no te ataca al irte" },
  "Alborotador de taberna": {
    pide: null,
    texto:
      "+1 a Fuerza o Constitución; tu puño hace 1d4, usás cualquier cosa de arma y agarrás con la adicional",
  },
  Alerta: { pide: null, texto: "+5 a la iniciativa y no te pueden sorprender" },
  "Asesino de magos": {
    pide: null,
    texto:
      "atacás con tu reacción a quien lanza un conjuro al lado, y salvás con ventaja contra sus conjuros",
  },
  "Atacante salvaje": {
    pide: null,
    texto: "una vez por turno repetís el daño de cerca y te quedás con el mejor",
  },
  Atleta: { pide: null, texto: "+1 a Fuerza o Destreza; te levantás con 5 pies y trepás sin frenarte" },
  Cargar: { pide: null, texto: "si corrés, atacás o empujás con la adicional: +5 al daño o 10 pies" },
  Centinela: {
    pide: null,
    texto:
      "tu ataque de oportunidad los frena en seco, no sirve destrabarse, y castigás a quien ataca a otro al lado",
  },
  "Combatiente montado": {
    pide: null,
    texto: "montado, ventaja contra los más chicos que tu montura, y la cuidás",
  },
  "Conjurador de guerra": {
    pide: "conjuros",
    texto: "ventaja para mantener la concentración, y un conjuro como ataque de oportunidad",
  },
  "Duelista defensivo": {
    pide: ["des"],
    texto: "con un arma sutil, tu reacción suma tu competencia a la CA contra un golpe de cerca",
  },
  Duro: {
    pide: null,
    texto: "+1 a Constitución; tus dados de golpe curan al menos el doble de tu Constitución",
  },
  "Experto en armadura media": {
    pide: { armadura: "media" },
    texto: "la armadura media no te hace ruido y le sumás hasta 3 de Destreza",
  },
  "Experto en armadura pesada": {
    pide: { armadura: "pesada" },
    texto: "+1 a Fuerza; con armadura pesada, las armas no mágicas te hacen 3 menos",
  },
  "Experto en armas": { pide: null, texto: "+1 a Fuerza o Destreza y cuatro armas que aprendés a usar" },
  "Experto en armas de asta": {
    pide: null,
    texto: "un golpe más con el otro extremo (1d4), y atacás a quien se acerca",
  },
  "Experto en ballestas": {
    pide: null,
    texto: "disparás de cerca sin desventaja y la ballesta de mano da un tiro más",
  },
  "Experto en escudos": {
    pide: null,
    texto: "empujás con la adicional, y tu escudo suma a la Destreza contra lo que va solo a vos",
  },
  "Explorador de mazmorras": {
    pide: null,
    texto: "ventaja para ver puertas secretas y esquivar trampas, que te hacen la mitad",
  },
  Francotirador: {
    pide: null,
    texto: "la distancia y la cobertura no te molestan, y podés cambiar -5 al ataque por +10 al daño",
  },
  "Francotirador de conjuros": {
    pide: "conjuros",
    texto: "un truco de ataque; tus conjuros de ataque llegan al doble e ignoran la cobertura",
  },
  "Fuertemente acorazado": {
    pide: { armadura: "media" },
    texto: "+1 a Fuerza y aprendés a usar armadura pesada",
  },
  "Gran experto en armas": {
    pide: null,
    texto:
      "un golpe más si hacés un crítico o bajás a alguien, y con armas pesadas -5 al ataque por +10 al daño",
  },
  Habilidoso: { pide: null, texto: "tres habilidades más" },
  "Iniciado en la magia": { pide: null, texto: "dos trucos y un conjuro de nivel 1 de otra clase" },
  "Líder inspirador": {
    pide: ["car"],
    texto: "con 10 minutos de charla, seis aliados ganan tu nivel + Carisma en PV temporales",
  },
  "Ligeramente acorazado": { pide: null, texto: "+1 a Fuerza o Destreza y aprendés a usar armadura ligera" },
  Lingüista: { pide: null, texto: "+1 a Inteligencia, tres idiomas y mensajes en clave" },
  "Luchador a dos armas": {
    pide: null,
    texto: "+1 a la CA con un arma en cada mano, que no hace falta que sean ligeras",
  },
  "Mente aguda": {
    pide: null,
    texto: "+1 a Inteligencia; sabés el norte y la hora, y recordás todo lo del mes",
  },
  "Moderadamente acorazado": {
    pide: { armadura: "ligera" },
    texto: "+1 a Fuerza o Destreza y aprendés a usar armadura media y escudo",
  },
  Observador: {
    pide: null,
    texto: "+1 a Inteligencia o Sabiduría, +5 a tu Percepción pasiva, y leés los labios",
  },
  Resistente: { pide: null, texto: "+1 a un atributo y competencia en sus salvaciones" },
  Ritualista: { pide: ["intel", "sab"], texto: "un libro con dos conjuros que lanzás como rituales" },
  Sanador: {
    pide: null,
    texto: "con un kit de sanador curás 1d6 + 4 y sus dados de golpe, una vez por descanso",
  },
  Vigoroso: { pide: null, texto: "+2 PV por cada nivel" },
};

/** Las dotes que tomó subiendo de nivel ("Dote: Alerta (del manual)"), por su nombre. */
export const dotesDe = (rasgos: readonly string[]) =>
  rasgos.flatMap((r) => /^Dote: ([^(:]+?)\s*(?:[(:]|$)/.exec(r)?.[1] ?? []);

const clave = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** El nombre del manual que corresponde a lo que eligió, o null si no es ninguno. */
export const enElManual = (nombre: string, lista: readonly string[]) =>
  lista.find((x) => clave(x) === clave(nombre)) ?? null;
