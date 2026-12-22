import type { Clase } from "./clases";
import type { Atributo } from "./ficha";

// Las subclases y dotes del Manual del Jugador que no están en el SRD: solo los nombres (lo que hacen lo cuenta el
// DM). Son las únicas que se pueden elegir: así nadie escribe un poder inventado al subir de nivel.

export const OTRAS_SUBCLASES: Record<Clase, string[]> = {
  barbaro: ["Senda del Guerrero Totémico"],
  bardo: ["Colegio del Valor"],
  brujo: ["La Archihada", "El Gran Antiguo"],
  clerigo: [
    "Dominio del Conocimiento",
    "Dominio de la Guerra",
    "Dominio de la Luz",
    "Dominio de la Naturaleza",
    "Dominio de la Superchería",
    "Dominio de la Tempestad",
  ],
  druida: ["Círculo de la Luna"],
  explorador: ["Señor de las Bestias"],
  guerrero: ["Caballero arcano", "Maestro de batalla"],
  hechicero: ["Magia salvaje"],
  mago: [
    "Escuela de Abjuración",
    "Escuela de Adivinación",
    "Escuela de Conjuración",
    "Escuela de Encantamiento",
    "Escuela de Ilusión",
    "Escuela de Nigromancia",
    "Escuela de Transmutación",
  ],
  monje: ["Camino de la Sombra", "Camino de los Cuatro Elementos"],
  paladin: ["Juramento de los Ancestros", "Juramento de Venganza"],
  picaro: ["Asesino", "Bribón arcano"],
};

/** Lo que pide una dote: un atributo en 13 (o alguno de varios) o saber lanzar conjuros. */
type Requisito = Atributo[] | "conjuros";
export const OTRAS_DOTES: Record<string, Requisito | null> = {
  Acechador: ["des"],
  Actor: null,
  "Adepto elemental": "conjuros",
  "Adepto marcial": null,
  Afortunado: null,
  Ágil: null,
  "Alborotador de taberna": null,
  Alerta: null,
  "Asesino de magos": null,
  "Atacante salvaje": null,
  Atleta: null,
  Cargar: null,
  Centinela: null,
  "Combatiente montado": null,
  "Conjurador de guerra": "conjuros",
  "Duelista defensivo": ["des"],
  Duro: null,
  "Experto en armadura media": null,
  "Experto en armadura pesada": null,
  "Experto en armas": null,
  "Experto en armas de asta": null,
  "Experto en ballestas": null,
  "Experto en escudos": null,
  "Explorador de mazmorras": null,
  Francotirador: null,
  "Francotirador de conjuros": "conjuros",
  "Fuertemente acorazado": null,
  "Gran experto en armas": null,
  Habilidoso: null,
  "Iniciado en la magia": null,
  "Líder inspirador": ["car"],
  "Ligeramente acorazado": null,
  Lingüista: null,
  "Luchador a dos armas": null,
  "Mente aguda": null,
  "Moderadamente acorazado": null,
  Observador: null,
  Resistente: null,
  Ritualista: ["intel", "sab"],
  Sanador: null,
  Vigoroso: null,
};

const clave = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** El nombre del manual que corresponde a lo que eligió, o null si no es ninguno. */
export const enElManual = (nombre: string, lista: readonly string[]) =>
  lista.find((x) => clave(x) === clave(nombre)) ?? null;
