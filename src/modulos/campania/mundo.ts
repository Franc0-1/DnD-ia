import { crearRng, type Rng } from "@/modulos/reglas";

/** Tablas aleatorias: la semilla de la campaña elige una fila de cada una y la IA arma el mundo con eso. */
export const TABLAS = {
  tono: [
    "aventura heroica",
    "misterio y conspiración",
    "horror gótico",
    "exploración de ruinas",
    "intriga política",
    "supervivencia en tierras salvajes",
  ],
  lugarInicial: [
    "un pueblo de pescadores en la costa",
    "una ciudad amurallada en un cruce de caminos",
    "una aldea minera en las montañas",
    "un puesto fronterizo junto a un bosque antiguo",
    "un monasterio en un desfiladero",
    "un mercado flotante sobre un río",
  ],
  villano: [
    "un nigromante que quiere traer de vuelta a alguien que perdió",
    "una noble que hizo un pacto con un demonio",
    "un dragón joven que reclama la región como suya",
    "un culto que adora a una entidad olvidada",
    "un mercenario convertido en señor de la guerra",
    "una bruja de la ciénaga a la que el pueblo ofendió",
  ],
  gancho: [
    "desaparecen viajeros en el camino",
    "una plaga arruina las cosechas",
    "alguien robó un mapa antiguo",
    "un temblor abrió una caverna desconocida",
    "llega un mensajero herido con una advertencia",
    "ofrecen una recompensa por un fugitivo",
  ],
  faccion: [
    "un gremio de ladrones",
    "una orden de caballeros en decadencia",
    "druidas que protegen el bosque",
    "una compañía de comercio sin escrúpulos",
    "un templo que guarda secretos",
    "una banda de goblins con un líder astuto",
  ],
  monstruos: [
    "no-muertos",
    "goblins y trasgos",
    "bestias corrompidas",
    "elementales",
    "hombres lagarto",
    "constructos antiguos",
  ],
  giro: [
    "un aliado es el villano disfrazado",
    "el villano intenta evitar algo peor",
    "el objeto que todos buscan está maldito",
    "dos facciones se disputan el mismo premio",
    "el pueblo esconde un pacto antiguo",
    "el gancho era una trampa",
  ],
} as const;

export type Ingredientes = { [K in keyof typeof TABLAS]: (typeof TABLAS)[K][number] };

const elegir = <T>(rng: Rng, lista: readonly T[]): T => lista[Math.floor(rng() * lista.length)]!;

/** La misma semilla da siempre los mismos ingredientes. */
export function tirarIngredientes(semilla: number): Ingredientes {
  const rng = crearRng(semilla);
  return Object.fromEntries(
    Object.entries(TABLAS).map(([tabla, filas]) => [tabla, elegir(rng, filas)]),
  ) as Ingredientes;
}
